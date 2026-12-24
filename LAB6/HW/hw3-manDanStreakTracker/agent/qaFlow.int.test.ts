import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BROWSER_CHANNEL, FAKE, plantLeaks, serveStatic, tempWorkspace } from '../mcp-audit-server/src/testkit';
import { loadMcpTools, type McpTools } from './mcpTools';
import { createQaAgent } from './qaAgent';
import { runWithApprovals } from './runWithApprovals';
import { scriptedModel } from './scriptedModel';

const TARGET = 'src/ReactionCard.tsx';
const DIFF = [
  `--- a/${TARGET}`,
  `+++ b/${TARGET}`,
  '@@ -3,6 +3,6 @@',
  '   return (',
  '     <figure>',
  '-      <img src={src} />',
  '+      <img src={src} alt="" />',
  '       <figcaption>{caption}</figcaption>',
  '     </figure>',
  '   );',
  '',
].join('\n');

/** A QA "model": audit the page, scan src/, then propose one fix. */
const qaScript = () =>
  scriptedModel([
    { calls: [{ toolName: 'auditWcag', input: { route: '/index.html' } }] },
    { calls: [{ toolName: 'scanSecrets', input: { dir: 'src' } }] },
    { calls: [{ toolName: 'applyPatch', input: { path: TARGET, diff: DIFF } }] },
    { text: (ctx) => ctx.toolOutputs.map((o) => o.split('\n')[0] ?? '').join(' | ') },
  ]);

describe('QA agent end-to-end: ToolLoopAgent → mcp-audit-server (stdio) → axe in a real browser → patch', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let site: Awaited<ReturnType<typeof serveStatic>>;
  let mcp: McpTools;
  beforeAll(async () => {
    ws = await tempWorkspace();
    await plantLeaks(ws.root);
    site = await serveStatic(ws.root);
    mcp = await loadMcpTools({ workspaceRoot: ws.root, auditBaseUrl: site.url, browserChannel: BROWSER_CHANNEL });
  });
  afterAll(async () => {
    await mcp.close();
    await site.close();
    await ws.dispose();
  });

  it('denied: audit and scan report real findings, the file is never touched', async () => {
    const before = await readFile(path.join(ws.root, TARGET), 'utf8');
    const run = await runWithApprovals(createQaAgent(qaScript(), mcp), 'Audit and fix what you can.', () => Promise.resolve(false));
    expect(run.toolCalls).toEqual(['auditWcag', 'scanSecrets', 'applyPatch']);
    expect(run.approvals.map((a) => a.approved)).toEqual([false]);
    const [audit, scan, patch] = run.toolResults.map((r) => r.output);
    expect(audit).toMatch(/WCAG 2\.2 AA violation\(s\)/);
    expect(audit).toContain('image-alt');
    expect(scan).toMatch(/leak\(s\) in src/);
    // The scan result is what the model sees: no credential may survive redaction.
    // (The legacy Heroku hostname is reported as-is: it is an endpoint to remove, not a secret.)
    for (const value of [FAKE.aws, FAKE.github, FAKE.anthropic]) expect(scan).not.toContain(value);
    expect(scan).toContain(FAKE.heroku);
    expect(patch).toBe('DENIED: Denied by a human reviewer; do not retry');
    expect(await readFile(path.join(ws.root, TARGET), 'utf8')).toBe(before);
  });

  it('approved: the human sees the exact diff, and only then is it applied', async () => {
    const seen: unknown[] = [];
    const run = await runWithApprovals(createQaAgent(qaScript(), mcp), 'Audit and fix what you can.', (req) => {
      seen.push(req.input);
      return Promise.resolve(true);
    });
    expect(seen).toEqual([{ path: TARGET, diff: DIFF }]);
    expect(run.totalSteps).toBeLessThanOrEqual(15);
    expect(run.text).toMatch(/Patched src\/ReactionCard\.tsx \(\+1 -1\)\.$/);
    expect(await readFile(path.join(ws.root, TARGET), 'utf8')).toContain('<img src={src} alt="" />');
  });
});
