/**
 * Lighthouse quality gate for the production build (HW6: accessibility >= 95).
 *
 *   npm run build && npm run lighthouse
 *
 * Serves dist/ with `vite preview`, audits it in headless Chrome (mobile and
 * desktop form factors), writes reports/lighthouse-summary.json plus HTML
 * reports, and exits 1 if any accessibility score is below the threshold.
 * Performance and best-practices are reported for information.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { preview } from 'vite';

export const A11Y_THRESHOLD = 0.95;
const PORT = 5263;

const server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'warn' });
const url = `http://127.0.0.1:${PORT}/`;
const chrome = await chromeLauncher.launch({
  chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
  ...(process.env.CHROME_PATH ? { chromePath: process.env.CHROME_PATH } : {}),
});

const results = [];
try {
  for (const [formFactor, config] of [['mobile', undefined], ['desktop', desktopConfig]]) {
    const run = await lighthouse(url, { port: chrome.port, output: ['json', 'html'], logLevel: 'error', onlyCategories: ['accessibility', 'performance', 'best-practices'] }, config);
    if (!run) throw new Error(`Lighthouse returned no result for ${formFactor}`);
    const { categories, audits } = run.lhr;
    const failedA11y = Object.values(audits)
      .filter((a) => a.scoreDisplayMode === 'binary' && a.score === 0 && categories.accessibility.auditRefs.some((r) => r.id === a.id))
      .map((a) => a.id);
    results.push({
      formFactor,
      accessibility: categories.accessibility.score,
      performance: categories.performance.score,
      bestPractices: categories['best-practices'].score,
      lcpMs: Math.round(audits['largest-contentful-paint'].numericValue ?? NaN),
      cls: audits['cumulative-layout-shift'].numericValue,
      failedA11yAudits: failedA11y,
    });
    await mkdir('reports', { recursive: true });
    await writeFile(`reports/lighthouse-${formFactor}.html`, run.report[1] ?? '');
  }
} finally {
  chrome.kill();
  await new Promise((resolve) => server.httpServer.close(resolve));
}

await writeFile('reports/lighthouse-summary.json', `${JSON.stringify({ url, threshold: A11Y_THRESHOLD, results }, null, 2)}\n`);
for (const r of results) {
  process.stdout.write(`${r.formFactor.padEnd(8)} accessibility ${Math.round(r.accessibility * 100)}  performance ${Math.round(r.performance * 100)}  best-practices ${Math.round(r.bestPractices * 100)}  LCP ${r.lcpMs} ms  CLS ${r.cls.toFixed(3)}${r.failedA11yAudits.length ? `  failed: ${r.failedA11yAudits.join(', ')}` : ''}\n`);
}
const below = results.filter((r) => r.accessibility < A11Y_THRESHOLD);
if (below.length > 0) {
  process.stderr.write(`Lighthouse accessibility below ${A11Y_THRESHOLD * 100} for: ${below.map((r) => r.formFactor).join(', ')}\n`);
  process.exitCode = 1;
}
