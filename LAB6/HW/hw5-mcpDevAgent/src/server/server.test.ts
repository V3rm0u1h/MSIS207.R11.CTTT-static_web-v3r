import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectInMemory, tempWorkspace } from '../test/helpers.js';
import { PatchOutput, ScanOutput, TOOL_NAMES } from './createServer.js';

describe('MCP tool contract (in-memory client)', () => {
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

  it('exposes exactly the three typed tools with input and output schemas', async () => {
    const { tools } = await mcp.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const t of tools) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.outputSchema?.type).toBe('object');
    }
  });

  it('annotations: the two audit tools are read-only, propose_a11y_patch is marked mutating', async () => {
    const { tools } = await mcp.client.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(byName.scan_env_secrets?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    expect(byName.audit_wcag_route?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    expect(byName.propose_a11y_patch?.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: false });
    expect(byName.propose_a11y_patch?.description).toMatch(/^MUTATING/);
    expect(byName.propose_a11y_patch?.description).toMatch(/explicit human approval/);
  });

  it('returns structuredContent matching the output schema, plus the JSON in a text block', async () => {
    const result = await mcp.client.callTool({ name: 'scan_env_secrets', arguments: {} });
    expect(ScanOutput.parse(result.structuredContent).passed).toBe(true);
    const text = (result.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
    expect(text).toContain('"passed":true');
  });

  it('tool failures come back as recoverable isError frames, not protocol errors', async () => {
    const result = await mcp.client.callTool({
      name: 'propose_a11y_patch',
      arguments: { path: 'src/PostCard.tsx', edit: { kind: 'replace', search: 'nope', replace: 'x' }, reason: 'test', wcag: '4.1.2' },
    });
    expect(result.isError).toBe(true);
    expect((result.content as Array<{ text: string }>)[0]?.text).toMatch(/^PATCH_NO_MATCH: /);
  });

  it('schema violations are rejected before the tool runs (strict inputs)', async () => {
    const result = await mcp.client.callTool({ name: 'scan_env_secrets', arguments: { path: '.', extra: true } });
    expect(result.isError).toBe(true);
  });

  it('propose_a11y_patch over MCP applies a jsx-refactor to the file and reports applied: true', async () => {
    const result = await mcp.client.callTool({
      name: 'propose_a11y_patch',
      arguments: {
        path: 'src/PostCard.tsx',
        edit: { kind: 'jsx-refactor', refactor: 'clickable-to-button', line: 10 },
        reason: 'Clickable span is not keyboard-operable',
        wcag: '2.1.1 Keyboard',
      },
    });
    const out = PatchOutput.parse(result.structuredContent);
    expect(out).toMatchObject({ applied: true, kind: 'jsx-refactor' });
    expect(out.diff).toMatch(/^\+\s*<button type="button" className="share" onClick=\{onShare\}>/m);
  });

  it('the input schema exposes both edit kinds (discriminated union) to MCP clients', async () => {
    const { tools } = await mcp.client.listTools();
    const schema = JSON.stringify(tools.find((t) => t.name === 'propose_a11y_patch')?.inputSchema);
    for (const part of ['"replace"', '"jsx-refactor"', '"add-aria-label"', '"add-img-alt"', '"clickable-to-button"']) expect(schema).toContain(part);
  });
});
