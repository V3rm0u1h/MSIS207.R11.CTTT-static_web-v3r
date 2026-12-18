import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tempWorkspace } from '../test/helpers.js';
import { closeAll, connectChromeDevTools, connectPlaywright, connectWebDevTools, type McpConnection } from './mcpConnections.js';
import { extractEvidence, lineDiff } from './report.js';
import { scriptedModel } from './scriptedModel.js';
import { runSelfHealingQa, scriptedQaPlan } from './selfHeal.js';
import { serveStatic } from './staticSite.js';

describe('self-healing QA loop (real Playwright MCP + Chrome DevTools MCP + our server)', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let site: Awaited<ReturnType<typeof serveStatic>>;
  const conns: McpConnection[] = [];

  beforeAll(async () => {
    ws = await tempWorkspace();
    site = await serveStatic(ws.root);
    conns.push(await connectWebDevTools(ws.root), await connectPlaywright(), await connectChromeDevTools());
  }, 90_000);
  afterAll(async () => {
    await closeAll(conns);
    await site.close();
    await ws.dispose();
  });

  it('denied patch: defect reported with evidence, source untouched', async () => {
    const url = `${site.origin}/index.html`;
    const before = await readFile(path.join(ws.root, 'index.html'), 'utf8');
    const report = await runSelfHealingQa({
      model: scriptedModel(scriptedQaPlan(url, false)),
      modelLabel: 'scripted',
      pageUrl: url,
      connections: conns,
      onApproval: async () => false,
    });
    expect(report.approvals).toEqual([expect.objectContaining({ toolName: 'apply_patch', approved: false })]);
    expect(await readFile(path.join(ws.root, 'index.html'), 'utf8')).toBe(before);
    const ev = extractEvidence(report);
    expect(ev.snapshotBefore).toEqual(['- generic [ref=e9]: Like']);
    expect(ev.snapshotAfter.join()).not.toContain('button');
  }, 90_000);

  it('approved patch: button in the a11y tree, LCP/CLS, 404 and console error captured', async () => {
    const url = `${site.origin}/index.html`;
    const before = await readFile(path.join(ws.root, 'index.html'), 'utf8');
    const report = await runSelfHealingQa({
      model: scriptedModel(scriptedQaPlan(url, true)),
      modelLabel: 'scripted',
      pageUrl: url,
      connections: conns,
      onApproval: async () => true,
    });
    expect(report.totalSteps).toBeLessThanOrEqual(20);
    const ev = extractEvidence(report);
    expect(ev.snapshotAfter.some((l) => /^- button "Like"/.test(l))).toBe(true);
    expect(ev.lint[0]).toContain('clickable-div');
    expect(ev.metrics.some((m) => /^- LCP: \d+ ms$/.test(m))).toBe(true);
    expect(ev.metrics).toContain('- CLS: 0.00');
    expect(ev.failedRequests).toEqual([expect.stringMatching(/GET http:\/\/127\.0\.0\.1:\d+\/feed\.json \[404\]$/)]);
    expect(ev.consoleErrors).toHaveLength(1);
    const diff = lineDiff('index.html', before, await readFile(path.join(ws.root, 'index.html'), 'utf8'));
    expect(diff.split('\n').filter((l) => /^[-+]\s/.test(l))).toEqual([
      '-          <div class="like" onclick="like(1)">Like</div>',
      '+          <button type="button" class="like" onclick="like(1)">Like</button>',
    ]);
  }, 120_000);
});
