import { expect, test, type Page } from '@playwright/test';
import { captureSentry, streamedSpans, type EnvelopeItem } from './helpers';

async function hidePage(page: Page) {
  // web-vitals reports the final LCP / CLS / INP when the page is hidden.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
  });
}

/** Records Event Timing entries the way web-vitals' INP observer sees them (durationThreshold 16). */
async function observeInteractions(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __interactions: number[] };
    w.__interactions = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceEventTiming[]) if (e.interactionId > 0) w.__interactions.push(e.duration);
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  });
}

/**
 * An interaction's Event Timing entry is queued only after the next frame is presented,
 * later still on a loaded machine. Hiding the page before it exists ends the page with no INP.
 */
async function waitForInteractionEntry(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __interactions: number[] }).__interactions.length > 0, undefined, { timeout: 10_000 });
}

/** The span our trackCoreWebVitals wrote the vital to (it adds the budget verdict; Sentry's own vital spans do not). */
const vital = (items: readonly EnvelopeItem[], name: 'LCP' | 'INP' | 'CLS') => {
  const key = name.toLowerCase();
  const span = streamedSpans(items).find((s) => s.attributes[`web_vital.${key}.within_budget`] !== undefined);
  return span && { span: span.name, value: span.attributes[`browser.web_vital.${key}.value`]?.value as number, withinBudget: span.attributes[`web_vital.${key}.within_budget`]?.value };
};

test('Core Web Vitals reach Sentry from a real browser and meet the HW6 targets (LCP < 2.5 s, INP < 200 ms, CLS < 0.1)', async ({ page }) => {
  const items = await captureSentry(page);
  await page.goto('/');
  await expect(page.getByText('on (Sentry)')).toBeVisible();
  await observeInteractions(page);
  await page.getByRole('radio', { name: 'Away' }).click();
  await page.getByRole('button', { name: 'Add result' }).click();
  await expect(page.getByTestId('current-streak')).toHaveText('4');
  await waitForInteractionEntry(page);
  await hidePage(page);

  await expect
    .poll(() => ['LCP', 'INP', 'CLS'].filter((n) => vital(items, n as 'LCP') !== undefined), {
      timeout: 15_000,
      message: `vitals seen; spans so far: ${JSON.stringify(streamedSpans(items).map((sp) => [sp.name, Object.keys(sp.attributes).filter((k) => k.includes('web_vital'))]))}`,
    })
    .toEqual(['LCP', 'INP', 'CLS']);
  const lcp = vital(items, 'LCP')!;
  const inp = vital(items, 'INP')!;
  const cls = vital(items, 'CLS')!;
  test.info().annotations.push({ type: 'web-vitals', description: `LCP ${lcp.value} ms on "${lcp.span}", INP ${inp.value} ms on "${inp.span}", CLS ${cls.value} on "${cls.span}"` });
  // Each vital lands on the pageload span if it is still open, otherwise on its own "web-vital X" span.
  for (const v of [lcp, inp, cls]) expect(['Pageload', 'web-vital LCP', 'web-vital INP', 'web-vital CLS']).toContain(v.span);
  expect([lcp.withinBudget, inp.withinBudget, cls.withinBudget]).toEqual([true, true, true]);
  expect(lcp.value).toBeLessThan(2500);
  expect(inp.value).toBeLessThan(200);
  expect(cls.value).toBeLessThan(0.1);
});

test('an uncaught exception is reported to Sentry with its message', async ({ page }) => {
  const items = await captureSentry(page);
  await page.goto('/');
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('e2e: standings worker crashed');
    }, 0);
  });
  await expect
    .poll(() => items.filter((i) => i.type === 'event').flatMap((i) => ((i.payload.exception as { values?: Array<{ value?: string }> } | undefined)?.values ?? []).map((v) => v.value)), { timeout: 10_000 })
    .toContain('e2e: standings worker crashed');
});

test.describe('trace propagation targets', () => {
  async function traceHeadersFor(page: Page, url: string) {
    let headers: Record<string, string> = {};
    await page.route(url, async (route) => {
      headers = route.request().headers();
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    });
    await captureSentry(page);
    await page.goto('/');
    await page.evaluate(async (u) => {
      await fetch(u, { mode: 'cors' }).catch(() => undefined);
    }, url);
    return { trace: headers['sentry-trace'], baggage: headers.baggage };
  }

  for (const url of ['https://api.s3t-lab6.uit.edu.vn/v1/standings', 'http://localhost:5262/api/table']) {
    test(`sends sentry-trace and baggage to ${url}`, async ({ page }) => {
      const h = await traceHeadersFor(page, url);
      expect(h.trace).toMatch(/^[0-9a-f]{32}-[0-9a-f]{16}/);
      expect(h.baggage).toContain('sentry-trace_id=');
    });
  }

  for (const url of ['https://api.s3t-lab6.uit.edu.vn.attacker.example/collect', 'https://tracker.example/pixel?next=localhost', 'https://localhost.attacker.example/beacon']) {
    test(`never leaks trace headers to the look-alike host ${url}`, async ({ page }) => {
      const h = await traceHeadersFor(page, url);
      expect(h.trace).toBeUndefined();
      expect(h.baggage).toBeUndefined();
    });
  }
});
