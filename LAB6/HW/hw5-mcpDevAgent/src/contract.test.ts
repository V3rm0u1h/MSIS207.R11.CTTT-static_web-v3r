/**
 * The HW5 slide's contract table, checked against the running server and agent:
 *
 *   Tool 1 scan_env_secrets    readOnlyHint true   autonomous   static regex scan of .env, config and source dirs
 *   Tool 2 audit_wcag_route    readOnlyHint true   autonomous   headless Playwright accessibility tree
 *   Tool 3 propose_a11y_patch  readOnlyHint false  BLOCKED      toolApproval: 'user-approval', edits repo files
 */
import { readFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectQaServer, type McpConnection } from './agent/mcpConnection.js';
import { createQaAgent, TOOL_APPROVAL } from './agent/qaAgent.js';
import { scriptedModel } from './agent/scriptedModel.js';
import { PROJECT_ROOT } from './config.js';
import { connectInMemory, tempWorkspace } from './test/helpers.js';
import { serveStatic } from './test/staticSite.js';

const CONTRACT = [
  { tool: 'scan_env_secrets', readOnlyHint: true, approval: 'not-applicable', module: 'src/tools/scanEnvSecrets.ts', register: 'registerScanEnvSecretsTool' },
  { tool: 'audit_wcag_route', readOnlyHint: true, approval: 'not-applicable', module: 'src/tools/auditWcag.ts', register: 'registerWcagTool' },
  { tool: 'propose_a11y_patch', readOnlyHint: false, approval: 'user-approval', module: 'src/tools/a11yPatch.ts', register: 'registerA11yPatchTool' },
] as const;

describe('HW5 contract table: one row per tool', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let mcp: Awaited<ReturnType<typeof connectInMemory>>;
  beforeAll(async () => {
    ws = await tempWorkspace();
    mcp = await connectInMemory({ workspaceRoot: ws.root });
  });
  afterAll(async () => {
    await mcp.close();
    await ws.dispose();
  });

  it.each(CONTRACT)('$tool: readOnlyHint $readOnlyHint, agent approval $approval', async ({ tool, readOnlyHint, approval }) => {
    const { tools } = await mcp.client.listTools();
    expect(tools.find((t) => t.name === tool)?.annotations?.readOnlyHint).toBe(readOnlyHint);
    expect(TOOL_APPROVAL[tool]).toBe(approval);
  });

  it.each(CONTRACT)('$tool lives in its own module as $register(server: McpServer, ctx)', ({ module, register }) => {
    expect(readFileSync(path.join(PROJECT_ROOT, module), 'utf8')).toMatch(new RegExp(`export function ${register}\\(server: McpServer, ctx: ToolContext\\): void`));
  });

  it('every tool the server registers has a contract row (no ungoverned tool)', async () => {
    const { tools } = await mcp.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(CONTRACT.map((c) => c.tool).sort());
    expect(Object.keys(TOOL_APPROVAL).sort()).toEqual(CONTRACT.map((c) => c.tool).sort());
  });

  it('audit_wcag_route takes { url } (z.string().url()) and returns { violationCount, violations }', async () => {
    const { tools } = await mcp.client.listTools();
    const t = tools.find((x) => x.name === 'audit_wcag_route');
    expect(t?.inputSchema).toMatchObject({ type: 'object', required: ['url'], properties: { url: { type: 'string', format: 'uri' } } });
    expect(t?.outputSchema?.required).toEqual(expect.arrayContaining(['violationCount', 'violations']));
  });

  it('tool 3 is advertised as destructive so MCP hosts prompt for it too', async () => {
    const { tools } = await mcp.client.listTools();
    expect(tools.find((t) => t.name === 'propose_a11y_patch')?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe('autonomy over the real MCP stdio server and Microsoft Edge', () => {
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

  it('tools 1 and 2 run with no human in the loop; tool 3 is blocked even when the model calls it first', async () => {
    const source = await readFile(path.join(ws.root, 'src/PostCard.tsx'), 'utf8');
    const model = scriptedModel([
      {
        calls: [
          { toolName: 'propose_a11y_patch', input: { path: 'src/PostCard.tsx', edit: { kind: 'jsx-refactor', refactor: 'add-aria-label', line: 7, value: 'Like' }, reason: 'unlabeled button', wcag: '4.1.2' } },
          { toolName: 'scan_env_secrets', input: { path: '.' } },
          { toolName: 'audit_wcag_route', input: { url: `${site.baseUrl}/` } },
        ],
      },
      { text: 'not reached until a human answers' },
    ]);
    const result = await createQaAgent({ model, tools: mcp.tools }).generate({ prompt: 'fix everything' });

    const executed = result.steps.flatMap((s) => s.toolResults.map((r) => r.toolName)).sort();
    expect(executed).toEqual(['audit_wcag_route', 'scan_env_secrets']);
    const pending = result.content.filter((p) => p.type === 'tool-approval-request');
    expect(pending).toMatchObject([{ toolCall: { toolName: 'propose_a11y_patch' } }]);
    expect(await readFile(path.join(ws.root, 'src/PostCard.tsx'), 'utf8')).toBe(source);
    expect(await readdir(ws.root)).not.toContain('.a11y-patches');
  }, 90_000);
});
