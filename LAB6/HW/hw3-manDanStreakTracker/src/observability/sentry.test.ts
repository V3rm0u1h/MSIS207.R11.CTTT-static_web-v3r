import { afterEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
const browserTracingIntegration = vi.fn((options?: unknown) => ({ name: 'BrowserTracing', options }));
vi.mock('@sentry/react', () => ({ init, browserTracingIntegration, reactErrorHandler: () => () => undefined }));

const { createTracesSampler, focusKickoffs, initSentry, isMatchdayWindow, isPresignedUrl, redactUrl } = await import('./sentry');
const { readSentryConfig } = await import('../lib/env');

const config = { dsn: 'https://pub@o1.ingest.sentry.io/1', environment: 'test', tracesSampleRate: 0.2, matchdayTracesSampleRate: 0.05 };
const ctx = (parentSampled?: boolean) => ({
  name: 'pageload',
  attributes: {},
  ...(parentSampled === undefined ? {} : { parentSampled }),
  inheritOrSampleWith: (fallback: number) => (parentSampled === undefined ? fallback : parentSampled ? 1 : 0),
  normalizedRequest: undefined,
  spanContext: { traceId: 't', spanId: 's', traceFlags: 0 },
});
afterEach(() => init.mockClear());

describe('matchday sampling', () => {
  const kickoff = Date.UTC(2026, 8, 5, 14);
  it('the spike window runs from 1 h before to 2.5 h after kickoff', () => {
    expect(isMatchdayWindow(kickoff - 61 * 60_000, [kickoff])).toBe(false);
    expect(isMatchdayWindow(kickoff - 60 * 60_000, [kickoff])).toBe(true);
    expect(isMatchdayWindow(kickoff + 150 * 60_000, [kickoff])).toBe(true);
    expect(isMatchdayWindow(kickoff + 151 * 60_000, [kickoff])).toBe(false);
  });

  it('samples at the matchday rate during a spike, the normal rate otherwise, and inherits a parent decision', () => {
    const during = createTracesSampler(config, [kickoff], () => kickoff);
    const quiet = createTracesSampler(config, [kickoff], () => kickoff + 24 * 3_600_000);
    expect(during(ctx() as never)).toBe(0.05);
    expect(quiet(ctx() as never)).toBe(0.2);
    expect(quiet(ctx(true) as never)).toBe(1);
  });

  it('the bundled schedule yields one kickoff per Man Dan fixture (38)', () => {
    expect(focusKickoffs()).toHaveLength(38);
  });
});

describe('initSentry', () => {
  it('is off without a valid DSN or with an out-of-range rate', () => {
    expect(readSentryConfig({})).toBeNull();
    expect(readSentryConfig({ VITE_SENTRY_DSN: 'not a url' })).toBeNull();
    expect(readSentryConfig({ VITE_SENTRY_DSN: config.dsn, VITE_SENTRY_TRACES_SAMPLE_RATE: '7' })).toBeNull();
    expect(initSentry(null)).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('defaults the rates and environment from a DSN alone', () => {
    expect(readSentryConfig({ VITE_SENTRY_DSN: config.dsn })).toEqual({ dsn: config.dsn, environment: 'development', tracesSampleRate: 0.2, matchdayTracesSampleRate: 0.05 });
  });

  it('registers browserTracingIntegration (web vitals: LCP, CLS, INP), API-only propagation and no PII', () => {
    expect(initSentry(config, [])).toBe(true);
    const options = init.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(browserTracingIntegration).toHaveBeenCalledTimes(1);
    expect(options['integrations']).toEqual([expect.objectContaining({ name: 'BrowserTracing' })]);
    expect(options['tracePropagationTargets']).toEqual([/^\/api\//]);
    expect(options['dataCollection']).toMatchObject({ userInfo: false, cookies: false, urlQueryParams: false });
    expect(typeof options['tracesSampler']).toBe('function');
    expect(options).not.toHaveProperty('tracesSampleRate');
  });

  it('presigned URLs get no span and are redacted from breadcrumbs', () => {
    initSentry(config, []);
    const tracing = browserTracingIntegration.mock.calls[0]?.[0] as { shouldCreateSpanForRequest: (u: string) => boolean };
    const signed = 'https://r2.example/evidence/fan1/1.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef';
    expect(tracing.shouldCreateSpanForRequest(signed)).toBe(false);
    expect(tracing.shouldCreateSpanForRequest('/api/v2/posts')).toBe(true);
    const options = init.mock.calls[0]?.[0] as { beforeBreadcrumb: (b: { data?: Record<string, unknown> }) => { data?: Record<string, unknown> } };
    expect(options.beforeBreadcrumb({ data: { url: signed } }).data?.['url']).toBe('https://r2.example/evidence/fan1/1.png?[redacted]');
    expect(isPresignedUrl('/api/v2/league')).toBe(false);
    expect(redactUrl('https://a/b?c=d')).toBe('https://a/b?[redacted]');
  });
});
