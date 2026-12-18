import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { tool } from 'ai';
import * as z from 'zod/v4';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tempWorkspace } from '../test/helpers.js';
import { connectWebDevTools, type McpConnection } from './mcpConnections.js';
import { createQaAgent, MAX_STEPS } from './qaAgent.js';
import { runWithApprovals } from './runWithApprovals.js';
import { scriptedModel } from './scriptedModel.js';

describe('loop containment', () => {
  it('a model that never stops calling tools is cut off at isStepCount(20)', async () => {
    let executions = 0;
    // A read-only tool name, so the approval gate does not pause the loop first.
    const model = scriptedModel([{ calls: [{ toolName: 'browser_snapshot', input: {} }] }], { repeatLast: true });
    const agent = createQaAgent({
      model,
      tools: { browser_snapshot: tool({ inputSchema: z.object({}), execute: async () => ++executions }) },
    });
    const result = await agent.generate({ prompt: 'loop forever' });
    expect(result.steps).toHaveLength(MAX_STEPS);
    expect(model.doGenerateCalls).toHaveLength(20);
    expect(executions).toBe(20);
  });

  it('an unknown tool pauses for approval instead of looping', async () => {
    const model = scriptedModel([{ calls: [{ toolName: 'ping', input: {} }] }], { repeatLast: true });
    const agent = createQaAgent({ model, tools: { ping: tool({ inputSchema: z.object({}), execute: async () => 1 }) } });
    const result = await agent.generate({ prompt: 'loop forever' });
    expect(result.steps).toHaveLength(1);
    expect(result.content.some((p) => p.type === 'tool-approval-request')).toBe(true);
  });

  it('refuses a step budget above the ceiling', () => {
    const model = scriptedModel([{ text: 'x' }]);
    expect(() => createQaAgent({ model, tools: {}, maxSteps: 50 })).toThrow(TypeError);
  });
});

describe('human-in-the-loop gate on apply_patch (real MCP server over stdio)', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let mcp: McpConnection;
  const patch = {
    path: 'index.html',
    search: '<div class="like" onclick="like(1)">Like</div>',
    replace: '<button type="button" class="like" onclick="like(1)">Like</button>',
    reason: 'clickable div is not keyboard reachable (Project rule 1, WCAG 2.1.1)',
  };
  const script = () =>
    scriptedModel([
      { calls: [{ toolName: 'lint_semantic_markup', input: { path: 'index.html' } }] },
      { calls: [{ toolName: 'apply_patch', input: patch }] },
      { text: (ctx) => `done; last tool output: ${ctx.toolOutputs.at(-1) ?? 'none'}` },
    ]);

  beforeAll(async () => {
    ws = await tempWorkspace();
    mcp = await connectWebDevTools(ws.root);
  });
  afterAll(async () => {
    await mcp.close();
    await ws.dispose();
  });

  it('stops at a tool-approval-request and writes nothing on its own', async () => {
    const agent = createQaAgent({ model: script(), tools: mcp.tools });
    const result = await agent.generate({ prompt: 'fix the like control' });
    const requests = result.content.filter((p) => p.type === 'tool-approval-request');
    expect(requests).toHaveLength(1);
    expect(await readFile(path.join(ws.root, 'index.html'), 'utf8')).toContain('<div class="like"');
  });

  it('denied -> file untouched; approved -> patch applied and lint passes', async () => {
    const denied = await runWithApprovals(createQaAgent({ model: script(), tools: mcp.tools }), 'fix it', async () => false);
    expect(denied.approvals).toEqual([expect.objectContaining({ toolName: 'apply_patch', approved: false })]);
    expect(await readFile(path.join(ws.root, 'index.html'), 'utf8')).toContain('<div class="like"');

    const approved = await runWithApprovals(createQaAgent({ model: script(), tools: mcp.tools }), 'fix it', async () => true);
    expect(approved.approvals).toEqual([expect.objectContaining({ toolName: 'apply_patch', approved: true })]);
    expect(approved.text).toContain('"applied":true');
    const html = await readFile(path.join(ws.root, 'index.html'), 'utf8');
    expect(html).toContain('<button type="button" class="like"');
    const lint = await mcp.client.callTool({ name: 'lint_semantic_markup', arguments: { path: 'index.html' } });
    expect(lint.structuredContent).toMatchObject({ passed: true });
  });
});
