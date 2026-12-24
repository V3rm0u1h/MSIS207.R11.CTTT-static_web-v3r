import * as Sentry from '@sentry/react';
import type { Metric } from 'web-vitals';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initObservability, isWithinBudget, TRACE_PROPAGATION_TARGETS, trackCoreWebVitals, vitalUnit } from './observability';

/** Fictional DSN; the capture transport below means nothing ever leaves the test process. */
const TEST_DSN = 'https://publickey@o0.ingest.example.invalid/1';

interface Item {
  type?: string;
  /** transaction name (static lifecycle) or span name (stream lifecycle) */
  transaction?: string;
  name?: string;
  attributes?: Record<string, { value: unknown }>;
  measurements?: Record<string, { value: number; unit: string }>;
  message?: string;
  level?: string;
  exception?: { values?: Array<{ value?: string }> };
}

function captureTransport() {
  const items: Item[] = [];
  let sends = 0;
  const transport = () => ({
    send: async (envelope: unknown) => {
      sends += 1;
      // Envelope = [headers, [[itemHeaders, payload], ...]]
      const [, entries] = envelope as [unknown, Array<[{ type: string }, Item & { items?: Item[] }]>];
      for (const [header, payload] of entries) {
        // Span streaming (Sentry 11 default) sends { version: 2, items: [span, ...] } under type "span".
        if (header.type === 'span') for (const span of payload.items ?? []) items.push({ ...span, type: 'span' });
        else items.push({ ...payload, type: header.type });
      }
      return { statusCode: 200 };
    },
    flush: async () => true,
  });
  return { items, transport, sends: () => sends };
}

const metric = (name: Metric['name'], value: number, rating: Metric['rating'] = 'good'): Metric => ({ name, value, rating, delta: value, id: `v5-${name}-${value}`, entries: [], navigationType: 'navigate', navigationId: 1 });

let sink: ReturnType<typeof captureTransport>;
beforeEach(() => {
  sink = captureTransport();
});
afterEach(async () => {
  await Sentry.close();
});

const transactions = () => sink.items.filter((i) => i.type === 'transaction');
const spans = () => sink.items.filter((i) => i.type === 'span');
const attr = (i: Item | undefined, key: string) => i?.attributes?.[key]?.value;
const events = () => sink.items.filter((i) => i.type === 'event');

describe('trackCoreWebVitals', () => {
  describe.each(['stream', 'static'] as const)('traceLifecycle %s', (traceLifecycle) => {
    const init = () => initObservability({ dsn: TEST_DSN, transport: sink.transport, integrations: [], traceLifecycle });
    const valueOf = (name: string, key: string) =>
      traceLifecycle === 'static'
        ? transactions().find((t) => t.transaction === name)?.measurements?.[key.toUpperCase()]?.value
        : attr(spans().find((sp) => sp.name === name), `browser.web_vital.${key}.value`);

    it('a vital reported after the pageload span has ended (INP on interaction) still reaches Sentry', async () => {
      init();
      trackCoreWebVitals(metric('INP', 120));
      await Sentry.flush(2000);
      expect(valueOf('web-vital INP', 'inp')).toBe(120);
    });

    it('a vital reported while the pageload span is active lands on that span', async () => {
      init();
      Sentry.startSpan({ name: 'pageload /', op: 'pageload' }, () => {
        trackCoreWebVitals(metric('LCP', 1800));
      });
      await Sentry.flush(2000);
      expect(valueOf('pageload /', 'lcp')).toBe(1800);
      expect(valueOf('web-vital LCP', 'lcp')).toBeUndefined();
    });
  });

  it('the static lifecycle keeps the measurement unit: milliseconds for LCP/INP, none for CLS', async () => {
    expect(vitalUnit('CLS')).toBe('none');
    expect(vitalUnit('LCP')).toBe('millisecond');
    initObservability({ dsn: TEST_DSN, transport: sink.transport, integrations: [], traceLifecycle: 'static' });
    trackCoreWebVitals(metric('CLS', 0.04));
    trackCoreWebVitals(metric('INP', 64));
    await Sentry.flush(2000);
    expect(transactions().find((t) => t.transaction === 'web-vital CLS')?.measurements?.CLS).toEqual({ value: 0.04, unit: 'none' });
    expect(transactions().find((t) => t.transaction === 'web-vital INP')?.measurements?.INP).toEqual({ value: 64, unit: 'millisecond' });
  });

  it('the streamed span carries the budget verdict and rating for dashboards', async () => {
    initObservability({ dsn: TEST_DSN, transport: sink.transport, integrations: [] });
    trackCoreWebVitals(metric('INP', 260, 'needs-improvement'));
    await Sentry.flush(2000);
    const span = spans().find((sp) => sp.name === 'web-vital INP');
    expect(attr(span, 'web_vital.inp.within_budget')).toBe(false);
    expect(attr(span, 'web_vital.inp.rating')).toBe('needs-improvement');
  });

  it('LCP, INP and CLS on the same pageload span keep separate verdicts (no overwrite)', async () => {
    initObservability({ dsn: TEST_DSN, transport: sink.transport, integrations: [] });
    Sentry.startSpan({ name: 'pageload /', op: 'pageload' }, () => {
      trackCoreWebVitals(metric('LCP', 3100, 'poor'));
      trackCoreWebVitals(metric('INP', 80));
      trackCoreWebVitals(metric('CLS', 0.02));
    });
    await Sentry.flush(2000);
    const page = spans().find((sp) => sp.name === 'pageload /');
    expect([attr(page, 'web_vital.lcp.within_budget'), attr(page, 'web_vital.inp.within_budget'), attr(page, 'web_vital.cls.within_budget')]).toEqual([false, true, true]);
    expect([attr(page, 'browser.web_vital.lcp.value'), attr(page, 'browser.web_vital.inp.value'), attr(page, 'browser.web_vital.cls.value')]).toEqual([3100, 80, 0.02]);
  });

  it.each([
    ['LCP', 2499, true],
    ['LCP', 2500, false],
    ['INP', 199, true],
    ['INP', 200, false],
    ['CLS', 0.099, true],
    ['CLS', 0.1, false],
  ] as const)('budget edge: %s %d → within budget %s (targets LCP < 2.5 s, INP < 200 ms, CLS < 0.1)', (name, value, ok) => {
    expect(isWithinBudget(name, value)).toBe(ok);
  });

  it('a vital over budget also raises a warning event; one within budget does not', async () => {
    initObservability({ dsn: TEST_DSN, transport: sink.transport, integrations: [] });
    trackCoreWebVitals(metric('INP', 199));
    trackCoreWebVitals(metric('LCP', 3100, 'poor'));
    trackCoreWebVitals(metric('CLS', 0.25, 'poor'));
    await Sentry.flush(2000);
    expect(events().map((e) => [e.level, e.message])).toEqual([
      ['warning', 'Core Web Vital over budget: LCP 3100 ms (target < 2500 ms)'],
      ['warning', 'Core Web Vital over budget: CLS 0.250 (target < 0.1)'],
    ]);
  });
});

describe('initObservability', () => {
  it('without a DSN Sentry stays disabled and sends nothing', async () => {
    initObservability({ transport: sink.transport, integrations: [] });
    expect(Sentry.isEnabled()).toBe(false);
    Sentry.captureException(new Error('should not be sent'));
    trackCoreWebVitals(metric('LCP', 9999, 'poor'));
    await Sentry.flush(500);
    expect(sink.sends()).toBe(0);
  });

  it('captures exceptions when enabled', async () => {
    initObservability({ dsn: TEST_DSN, transport: sink.transport, integrations: [] });
    Sentry.captureException(new Error('standings render failed'));
    await Sentry.flush(2000);
    expect(events()[0]?.exception?.values?.[0]?.value).toBe('standings render failed');
  });
});

describe('trace propagation targets (the browser-level check is in e2e/observability.spec.ts)', () => {
  const allowed = (url: string) => TRACE_PROPAGATION_TARGETS.some((re) => re.test(url));
  it.each(['https://api.s3t-lab6.uit.edu.vn', 'https://api.s3t-lab6.uit.edu.vn/v1/standings', 'https://api.s3t-lab6.uit.edu.vn:8443/x?y=1', 'http://localhost:5261/api', 'http://localhost'])('allows %s', (url) => {
    expect(allowed(url)).toBe(true);
  });
  it.each(['https://api.s3t-lab6.uit.edu.vn.attacker.example/collect', 'https://localhost.attacker.example/', 'https://tracker.example/pixel?next=localhost', 'http://api.s3t-lab6.uit.edu.vn/v1', 'https://evil.example/https://api.s3t-lab6.uit.edu.vn'])('refuses %s', (url) => {
    expect(allowed(url)).toBe(false);
  });
});
