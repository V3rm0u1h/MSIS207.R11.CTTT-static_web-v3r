/**
 * Lighthouse gate: npm run build:static && npm run lighthouse
 * Serves dist/ with `vite preview`, audits it in headless Chrome (CHROME_PATH
 * overrides the browser) and fails unless accessibility >= 95.
 * Mobile and desktop form factors are both checked.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch } from 'chrome-launcher';
import lighthouse, { desktopConfig } from 'lighthouse';
import { preview } from 'vite';

export const MIN_ACCESSIBILITY = 95;
const ROOT = path.resolve(import.meta.dirname, '..');
const CATEGORIES = ['accessibility', 'best-practices', 'performance'] as const;

const server = await preview({ root: ROOT, preview: { port: 5251, strictPort: true, host: '127.0.0.1' }, logLevel: 'warn' });
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('vite preview did not report a URL');
const chrome = await launch({ chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'], ...(process.env['CHROME_PATH'] ? { chromePath: process.env['CHROME_PATH'] } : {}) });
let failed = false;
try {
  await mkdir(path.join(ROOT, 'reports'), { recursive: true });
  for (const formFactor of ['mobile', 'desktop'] as const) {
    const result = await lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: [...CATEGORIES] }, formFactor === 'desktop' ? desktopConfig : undefined);
    if (!result) throw new Error('Lighthouse returned no result');
    const scores = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round((result.lhr.categories[c]?.score ?? 0) * 100)]));
    const report = typeof result.report === 'string' ? result.report : (result.report[0] ?? '');
    await writeFile(path.join(ROOT, 'reports', `lighthouse-${formFactor}.json`), report);
    const a11yFails = Object.values(result.lhr.audits).filter((a) => a.score === 0 && result.lhr.categories['accessibility']?.auditRefs.some((r) => r.id === a.id));
    console.error(`[lighthouse] ${formFactor} ${url}: ${CATEGORIES.map((c) => `${c} ${String(scores[c])}`).join(', ')}`);
    for (const audit of a11yFails) console.error(`  failing a11y audit: ${audit.id} (${audit.title})`);
    if ((scores['accessibility'] ?? 0) < MIN_ACCESSIBILITY) failed = true;
  }
} finally {
  chrome.kill();
  await server.close();
}
if (failed) {
  console.error(`[lighthouse] accessibility below ${String(MIN_ACCESSIBILITY)}`);
  process.exitCode = 1;
}
