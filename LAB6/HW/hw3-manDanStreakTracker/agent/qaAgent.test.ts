import { tool } from 'ai';
import * as z from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { createQaAgent, MAX_STEPS, QA_INSTRUCTIONS, TOOL_APPROVAL } from './qaAgent';
import { runWithApprovals } from './runWithApprovals';
import { scriptedModel } from './scriptedModel';

/** Local stand-ins with the agent's tool names, so each test counts executions. */
function fakeTools() {
  const runs = { scanSecrets: 0, auditWcag: 0, applyPatch: 0 };
  return {
    runs,
    tools: {
      scanSecretsTool: tool({ inputSchema: z.object({ dir: z.string() }), execute: () => Promise.resolve(++runs.scanSecrets) }),
      auditWcagTool: tool({ inputSchema: z.object({ route: z.string() }), execute: () => Promise.resolve(++runs.auditWcag) }),
      applyPatchTool: tool({ inputSchema: z.object({ path: z.string(), diff: z.string() }), execute: () => Promise.resolve(++runs.applyPatch) }),
    },
  };
}

const PATCH_INPUT = { path: 'src/ReactionCard.tsx', diff: '--- a\n+++ b\n' };

describe('Sprint 3B governance settings', () => {
  it('uses the contract values verbatim', () => {
    expect(MAX_STEPS).toBe(15);
    expect(TOOL_APPROVAL).toEqual({ applyPatch: 'user-approval' });
    expect(QA_INSTRUCTIONS.startsWith('Autonomously audit project files for WCAG 2.2 AA violations and secret leaks. Never apply patches without approval.')).toBe(true);
  });

  it('a model that never stops calling a read-only tool is cut off at exactly 15 steps', async () => {
    const { tools, runs } = fakeTools();
    const model = scriptedModel([{ calls: [{ toolName: 'scanSecrets', input: { dir: 'src' } }] }], { repeatLast: true });
    const result = await createQaAgent(model, tools).generate({ prompt: 'loop forever' });
    expect(result.steps).toHaveLength(15);
    expect(model.doGenerateCalls).toHaveLength(15);
    expect(runs.scanSecrets).toBe(15);
  });

  it('read-only tools run unasked; applyPatch halts the loop for approval without executing', async () => {
    const { tools, runs } = fakeTools();
    const model = scriptedModel([
      { calls: [{ toolName: 'auditWcag', input: { route: '/' } }, { toolName: 'scanSecrets', input: { dir: 'src' } }] },
      { calls: [{ toolName: 'applyPatch', input: PATCH_INPUT }] },
      { text: 'must not be reached before approval' },
    ]);
    const result = await createQaAgent(model, tools).generate({ prompt: 'audit' });
    expect(runs).toEqual({ scanSecrets: 1, auditWcag: 1, applyPatch: 0 });
    const requests = result.content.filter((p) => p.type === 'tool-approval-request');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ toolCall: { toolName: 'applyPatch' } });
    expect(result.steps).toHaveLength(2);
  });
});

describe('runWithApprovals (human in the loop)', () => {
  const script = () =>
    scriptedModel([{ calls: [{ toolName: 'applyPatch', input: PATCH_INPUT }] }, { text: (ctx) => `done; saw ${String(ctx.toolOutputs.length)} tool result(s)` }]);

  it('approved: the patch runs once, after the human says yes', async () => {
    const { tools, runs } = fakeTools();
    const ask = vi.fn(() => Promise.resolve(true));
    const run = await runWithApprovals(createQaAgent(script(), tools), 'fix it', ask);
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ toolName: 'applyPatch', input: PATCH_INPUT }));
    expect(runs.applyPatch).toBe(1);
    expect(run.approvals).toEqual([expect.objectContaining({ toolName: 'applyPatch', approved: true })]);
    expect(run.toolResults).toEqual([{ toolName: 'applyPatch', output: '1' }]);
  });

  it('denied: the patch never runs and the model is told not to retry', async () => {
    const { tools, runs } = fakeTools();
    const model = script();
    const run = await runWithApprovals(createQaAgent(model, tools), 'fix it', () => Promise.resolve(false));
    expect(runs.applyPatch).toBe(0);
    expect(run.approvals[0]?.approved).toBe(false);
    expect(JSON.stringify(model.doGenerateCalls.at(-1)?.prompt)).toContain('Denied by a human reviewer; do not retry');
  });

  it('a prompt that throws or answers a non-boolean counts as "no"', async () => {
    const asks = [() => Promise.reject(new Error('stdin closed')), () => Promise.resolve('yes' as unknown as boolean)];
    for (const ask of asks) {
      const { tools, runs } = fakeTools();
      const run = await runWithApprovals(createQaAgent(script(), tools), 'fix it', ask);
      expect(runs.applyPatch).toBe(0);
      expect(run.approvals[0]?.approved).toBe(false);
    }
  });
});
