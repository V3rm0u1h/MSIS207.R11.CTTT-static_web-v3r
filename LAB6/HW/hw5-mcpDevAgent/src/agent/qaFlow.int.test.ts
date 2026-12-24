import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditOutput, PatchOutput } from '../server/createServer.js';
import { exec, tempWorkspace } from '../test/helpers.js';
import { serveStatic } from '../test/staticSite.js';
import { connectQaServer, type McpConnection } from './mcpConnection.js';
import { createQaAgent } from './qaAgent.js';
import { runWithApprovals } from './runWithApprovals.js';
import { scriptedModel, type ScriptContext } from './scriptedModel.js';

const PATCH = {
  path: 'src/PostCard.tsx',
  edit: { kind: 'jsx-refactor', refactor: 'add-aria-label', line: 7, value: 'Like' },
  reason: 'Icon-only Like button has no accessible name (audit: unlabeled-button)',
  wcag: '4.1.2 Name, Role, Value',
};

/** JSON payload of the n-th tool result (the server puts it after the summary line). */
function payload(ctx: ScriptContext, n: number): unknown {
  const text = ctx.toolOutputs[n] ?? '';
  return JSON.parse(text.slice(text.indexOf('\n') + 1));
}

/** A QA "model" that audits, scans, then proposes a patch only if the audit found the unnamed button. */
const qaScript = (baseUrl: string) =>
  scriptedModel([
    { calls: [{ toolName: 'audit_wcag_route', input: { url: `${baseUrl}/` } }] },
    { calls: [{ toolName: 'scan_env_secrets', input: { path: '.' } }] },
    {
      calls: [
        {
          toolName: 'propose_a11y_patch',
          input: (ctx) => {
            const audit = AuditOutput.parse(payload(ctx, 0));
            if (!audit.violations.some((f) => f.rule === 'unlabeled-button')) throw new Error('audit did not report the unnamed button');
            return PATCH;
          },
        },
      ],
    },
    { text: (ctx) => `Report: ${ctx.toolOutputs.length} tool results. ${ctx.toolOutputs.at(-1)?.split('\n')[0] ?? ''}` },
  ]);

describe('QA agent end-to-end: ToolLoopAgent → MCP stdio server → Playwright (Edge) → patch', () => {
  let site: Awaited<ReturnType<typeof serveStatic>>;
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let mcp: McpConnection;
  beforeAll(async () => {
    ws = await tempWorkspace();
    site = await serveStatic(ws.root);
    mcp = await connectQaServer({ workspaceRoot: ws.root, auditBaseUrl: site.baseUrl });
  }, 60_000);
  afterAll(async () => {
    await mcp.close();
    await site.close();
    await ws.dispose();
  });

  it('the MCP server offers exactly the governed tool set', () => {
    expect(Object.keys(mcp.tools).sort()).toEqual(['audit_wcag_route', 'propose_a11y_patch', 'scan_env_secrets']);
  });

  it('denied: audit and scan run, the patch is never written', async () => {
    const run = await runWithApprovals(createQaAgent({ model: qaScript(site.baseUrl), tools: mcp.tools }), 'Audit / and fix what you can.', async () => false);
    expect(run.toolCalls).toEqual(['audit_wcag_route', 'scan_env_secrets', 'propose_a11y_patch']);
    expect(run.approvals.map((a) => a.approved)).toEqual([false]);
    expect(run.toolResults.map((r) => r.toolName)).toEqual(['audit_wcag_route', 'scan_env_secrets', 'propose_a11y_patch']);
    expect(run.toolResults.at(-1)?.output).toBe('DENIED: Denied by a human reviewer; do not retry');
    expect(await readdir(ws.root)).not.toContain('.a11y-patches');
  }, 90_000);

  it('approved: the change is applied to the source, journaled, and reversible', async () => {
    const source = await readFile(path.join(ws.root, PATCH.path), 'utf8');
    const seen: unknown[] = [];
    const run = await runWithApprovals(createQaAgent({ model: qaScript(site.baseUrl), tools: mcp.tools }), 'Audit / and fix what you can.', async (req) => {
      seen.push(req.input);
      return true;
    });
    expect(seen).toEqual([PATCH]); // the human saw exactly what will be written
    expect(run.totalSteps).toBeLessThanOrEqual(15);
    const patchResult = run.toolResults.find((r) => r.toolName === 'propose_a11y_patch');
    const result = PatchOutput.parse(JSON.parse(patchResult!.output.slice(patchResult!.output.indexOf('\n') + 1)));
    expect(result).toMatchObject({ applied: true, kind: 'jsx-refactor', path: PATCH.path });
    const after = await readFile(path.join(ws.root, PATCH.path), 'utf8');
    expect(after).toContain('<button aria-label="Like" type="button" className="icon-like" onClick={onLike}>');
    await exec('git', ['init', '-q', ws.root]);
    await exec('git', ['-c', 'core.autocrlf=false', '-C', ws.root, 'apply', '-R', result.patchFile]);
    expect(await readFile(path.join(ws.root, PATCH.path), 'utf8')).toBe(source);
    expect(run.text).toMatch(/^Report: 3 tool results\. applied to src\/PostCard\.tsx \(\+1 -1\); journal \.a11y-patches\/.+\.patch$/);
  }, 90_000);
});
