/**
 * npm run audit:feed: needs the ex0 stack running (see README), or use
 * npm run test:e2e, which starts it through Playwright's webServer.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderFeedAuditReport } from './report.js';
import { runFeedAudit } from './runFeedAudit.js';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'reports');
const browser = process.env.AUDIT_BROWSER;
const result = await runFeedAudit(browser === 'chrome' || browser === 'chromium' || browser === 'msedge' ? { browser } : {});
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'sprint1-feed-audit.md'), renderFeedAuditReport(result), 'utf8');
process.stderr.write(`sprint1 feed audit: ${result.passed ? 'PASS' : 'FAIL'} -> reports/sprint1-feed-audit.md\n`);
process.exitCode = result.passed ? 0 : 1;
