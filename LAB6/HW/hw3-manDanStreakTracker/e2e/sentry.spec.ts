import { expect, test } from '@playwright/test';
import { attr, pngBytes, SENTRY, sentrySpans } from './helpers';

test.describe('Sentry RUM (@sentry/react browserTracingIntegration)', () => {
  test.beforeEach(async ({ request }) => {
    await request.delete(`${SENTRY}/_envelopes`);
  });

  test('reports the pageload with LCP, CLS and INP; CLS stays under the 0.1 "good" threshold', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.getByRole('table')).toBeVisible();
    // A low-end phone on matchday: each click blocks the main thread for 120 ms
    // (test-only handler), so every interaction clears the 40 ms Event Timing
    // threshold that INP is built on, whatever the speed of the CI machine.
    await page.evaluate(() => {
      document.addEventListener('click', () => {
        const end = performance.now() + 120;
        while (performance.now() < end) {
          /* busy wait */
        }
      }, { capture: true });
    });
    for (const name of ['Create an account instead', 'I already have an account', 'Create an account instead']) {
      await page.getByRole('button', { name }).click();
    }
    await page.waitForTimeout(300);
    // Report on page hide, as a phone does when the fan switches apps. The page
    // stays alive, so Sentry's request is not cut off by an unload.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    });

    const has = (spans: Awaited<ReturnType<typeof sentrySpans>>['spans']) =>
      spans.some((s) => attr(s, 'sentry.op') === 'ui.webvital.cls') && spans.some((s) => attr(s, 'browser.web_vital.inp.value') !== undefined);
    await expect.poll(async () => has((await sentrySpans(request)).spans), { timeout: 15_000 }).toBe(true);
    const { spans } = await sentrySpans(request);
    const op = (name: string) => spans.find((s) => attr(s, 'sentry.op') === name);

    expect(op('pageload')).toBeDefined();
    expect(attr(op('pageload'), 'sentry.environment')).toBe('local-stack');
    expect(Number(attr(op('ui.webvital.lcp'), 'browser.web_vital.lcp.value'))).toBeGreaterThan(0);
    const inp = spans.find((s) => attr(s, 'browser.web_vital.inp.value') !== undefined);
    expect(Number(attr(inp, 'browser.web_vital.inp.value'))).toBeGreaterThanOrEqual(0);
    expect(attr(inp, 'browser.web_vital.inp.interaction_type')).toBe('click');
    const cls = Number(attr(op('ui.webvital.cls'), 'browser.web_vital.cls.value'));
    expect(cls).toBeGreaterThanOrEqual(0);
    expect(cls).toBeLessThan(0.1);
  });

  test('API calls carry trace headers; presigned upload URLs never reach Sentry', async ({ page, request }) => {
    const traced: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v2/') && r.headers()['sentry-trace']) traced.push(r.url());
      if (r.method() === 'PUT') expect(r.headers()['sentry-trace']).toBeUndefined();
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Create an account instead' }).click();
    await page.getByLabel('Display name').fill('Trace Fan');
    await page.getByLabel('Email').fill(`trace-${Date.now()}@example.test`);
    await page.getByLabel('Password').fill('correct-horse-battery');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByLabel('Upload Verified Evidence').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: pngBytes(2048) });
    await page.getByLabel('Your reaction').fill(`trace check ${Date.now()}`);
    await page.getByRole('button', { name: 'Post reaction' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Reaction posted.' })).toBeVisible();
    await page.goto('about:blank');

    await expect.poll(async () => (await sentrySpans(request)).spans.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(traced.length).toBeGreaterThan(0);
    const { raw } = await sentrySpans(request);
    expect(raw).not.toContain('X-Amz-Signature');
    expect(raw).not.toContain('X-Amz-Credential');
  });
});
