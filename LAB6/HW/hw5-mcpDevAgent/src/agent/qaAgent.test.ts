import { tool } from 'ai';
import * as z from 'zod/v4';
import { describe, expect, it, vi } from 'vitest';
import { createQaAgent, MAX_STEPS, TOOL_APPROVAL } from './qaAgent.js';
import { runWithApprovals } from './runWithApprovals.js';
import { scriptedModel } from './scriptedModel.js';

/** Local stand-ins with the server's tool names, so each test counts executions. */
function fakeTools() {
  const runs = { scan_env_secrets: 0, audit_wcag_route: 0, propose_a11y_patch: 0 };
  const tools = {
    scan_env_secrets: tool({ inputSchema: z.object({ path: z.string() }), execute: async () => ++runs.scan_env_secrets }),
    audit_wcag_route: tool({ inputSchema: z.object({ url: z.string() }), execute: async () => ++runs.audit_wcag_route }),
    propose_a11y_patch: tool({ inputSchema: z.object({ path: z.string() }), execute: async () => ++runs.propose_a11y_patch }),
  };
  return { tools, runs };
}

describe('governance settings', () => {
  it('HW5 contract: tools 1-2 autonomous, tool 3 blocked behind user-approval; 15-step ceiling', () => {
    expect(MAX_STEPS).toBe(15);
    expect(TOOL_APPROVAL).toEqual({ scan_env_secrets: 'not-applicable', audit_wcag_route: 'not-applicable', propose_a11y_patch: 'user-approval' });
  });

  it('a model that never stops calling a read-only tool is cut off at exactly 15 steps', async () => {
    const { tools, runs } = fakeTools();
    const model = scriptedModel([{ calls: [{ toolName: 'scan_env_secrets', input: { path: '.' } }] }], { repeatLast: true });
    const result = await createQaAgent({ model, tools }).generate({ prompt: 'loop forever' });
    expect(result.steps).toHaveLength(15);
    expect(model.doGenerateCalls).toHaveLength(15);
    expect(runs.scan_env_secrets).toBe(15);
  });

  it('read-only tools run without asking; propose_a11y_patch stops the loop for approval and does not execute', async () => {
    const { tools, runs } = fakeTools();
    const model = scriptedModel([
      { calls: [{ toolName: 'audit_wcag_route', input: { url: 'http://127.0.0.1:5231/' } }, { toolName: 'scan_env_secrets', input: { path: '.' } }] },
      { calls: [{ toolName: 'propose_a11y_patch', input: { path: 'src/PostCard.tsx' } }] },
      { text: 'should not be reached before approval' },
    ]);
    const result = await createQaAgent({ model, tools }).generate({ prompt: 'audit' });
    expect(runs).toEqual({ scan_env_secrets: 1, audit_wcag_route: 1, propose_a11y_patch: 0 });
    const requests = result.content.filter((p) => p.type === 'tool-approval-request');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ toolCall: { toolName: 'propose_a11y_patch' } });
    expect(result.steps).toHaveLength(2);
  });

  it('refuses any tool the approval map does not govern', () => {
    const { tools } = fakeTools();
    const model = scriptedModel([{ text: 'x' }]);
    expect(() => createQaAgent({ model, tools: { ...tools, write_file: tool({ inputSchema: z.object({}), execute: async () => 1 }) } })).toThrow(/Ungoverned tools offered to the QA agent: write_file/);
  });
});

describe('runWithApprovals (human in the loop)', () => {
  const script = () =>
    scriptedModel([
      { calls: [{ toolName: 'propose_a11y_patch', input: { path: 'src/PostCard.tsx' } }] },
      { text: (ctx) => `done; saw ${ctx.toolOutputs.length} tool result(s)` },
    ]);

  it('approved: the patch tool runs once, after the human says yes', async () => {
    const { tools, runs } = fakeTools();
    const ask = vi.fn(async () => true);
    const run = await runWithApprovals(createQaAgent({ model: script(), tools }), 'fix it', ask);
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ toolName: 'propose_a11y_patch', input: { path: 'src/PostCard.tsx' } }));
    expect(runs.propose_a11y_patch).toBe(1);
    expect(run.approvals).toEqual([expect.objectContaining({ toolName: 'propose_a11y_patch', approved: true })]);
    expect(run.rounds).toBe(2);
    // The approved call runs before the resumed loop's first step; its result must still be reported.
    expect(run.toolResults).toEqual([{ toolName: 'propose_a11y_patch', output: '1' }]);
  });

  it('denied: the patch tool never runs and the model is told', async () => {
    const { tools, runs } = fakeTools();
    const model = script();
    const run = await runWithApprovals(createQaAgent({ model, tools }), 'fix it', async () => false);
    expect(runs.propose_a11y_patch).toBe(0);
    expect(run.approvals[0]?.approved).toBe(false);
    expect(JSON.stringify(model.doGenerateCalls.at(-1)?.prompt)).toContain('Denied by a human reviewer; do not retry');
  });

  it('a prompt that throws or returns a non-boolean counts as "no"', async () => {
    for (const ask of [async () => { throw new Error('stdin closed'); }, async () => 'yes' as unknown as boolean]) {
      const { tools, runs } = fakeTools();
      const run = await runWithApprovals(createQaAgent({ model: script(), tools }), 'fix it', ask);
      expect(runs.propose_a11y_patch).toBe(0);
      expect(run.approvals[0]?.approved).toBe(false);
    }
  });
});
