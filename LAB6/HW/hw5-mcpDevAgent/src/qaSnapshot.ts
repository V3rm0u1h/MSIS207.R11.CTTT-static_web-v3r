/**
 * Live demo of tool 2 without a model or API key:
 *   npm run qa:snapshot                 serves fixtures/site on loopback and audits / and /clean.html
 *   npm run qa:snapshot -- <url> ...    audits URLs on MCP_AUDIT_BASE_URL
 */
import { DEFAULT_WORKSPACE, readEnv } from './config.js';
import { serveStatic } from './test/staticSite.js';
import { auditWcagRoute } from './tools/auditWcag.js';

const env = readEnv();
const urls = process.argv.slice(2);
const site = urls.length === 0 ? await serveStatic(DEFAULT_WORKSPACE) : null;
const baseUrl = site?.baseUrl ?? env.MCP_AUDIT_BASE_URL;
const targets = urls.length > 0 ? urls : [`${baseUrl}/`, `${baseUrl}/clean.html`];
try {
  for (const url of targets) {
    const report = await auditWcagRoute(url, { baseUrl, channel: env.MCP_BROWSER_CHANNEL });
    process.stdout.write(`\n${report.url}  status ${String(report.status)}  ${report.nodeCount} tree nodes  violationCount ${report.violationCount}\n`);
    for (const v of report.violations) process.stdout.write(`  [${v.source}] ${v.impact.padEnd(8)} ${v.rule.padEnd(28)} ${v.target}\n`);
  }
} finally {
  await site?.close();
}
