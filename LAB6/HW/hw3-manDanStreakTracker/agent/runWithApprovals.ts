// Copied from LAB6/HW/hw2-webdevMcpAgent/src/agent (unchanged there).
import type { ModelMessage, ToolApprovalResponse } from 'ai';
import type { QaAgent } from './qaAgent';

export interface ApprovalRequest {
  approvalId: string;
  toolName: string;
  input: unknown;
}

/** Asked once per pending approval; resolve true only on an explicit human "yes". */
export type ApprovalHandler = (request: ApprovalRequest) => Promise<boolean>;

export interface QaRunResult {
  text: string;
  totalSteps: number;
  rounds: number;
  approvals: Array<ApprovalRequest & { approved: boolean }>;
  toolCalls: string[];
  toolResults: Array<{ toolName: string; output: string }>;
}

/** Approval round-trips per user turn; with 15 steps each the run stays bounded. */
export const MAX_APPROVAL_ROUNDS = 3;

/**
 * Runs the agent; whenever it stops on a 'user-approval' request, asks the
 * handler and resumes with the human's answer. A denied call never executes.
 */
export async function runWithApprovals(agent: QaAgent, prompt: string, onApproval: ApprovalHandler): Promise<QaRunResult> {
  const messages: ModelMessage[] = [{ role: 'user', content: prompt }];
  const run: QaRunResult = { text: '', totalSteps: 0, rounds: 0, approvals: [], toolCalls: [], toolResults: [] };

  for (let round = 1; round <= MAX_APPROVAL_ROUNDS; round += 1) {
    const result = await agent.generate({ messages });
    run.rounds = round;
    run.totalSteps += result.steps.length;
    run.text = result.text;
    for (const step of result.steps) for (const call of step.toolCalls) run.toolCalls.push(call.toolName);
    // Tool results come from responseMessages, not steps: a tool approved in the
    // previous round executes before the first step of this call, so its result
    // (the mutation the human approved) is only in the response messages.
    for (const message of result.responseMessages) {
      if (message.role !== 'tool') continue;
      for (const part of message.content) {
        if (part.type === 'tool-result') run.toolResults.push({ toolName: part.toolName, output: modelOutputText(part.output) });
      }
    }
    messages.push(...result.responseMessages);

    const pending = result.content.filter(
      (part): part is Extract<typeof part, { type: 'tool-approval-request' }> => part.type === 'tool-approval-request' && !part.isAutomatic,
    );
    if (pending.length === 0) return run;

    const responses: ToolApprovalResponse[] = [];
    for (const part of pending) {
      const request: ApprovalRequest = { approvalId: part.approvalId, toolName: part.toolCall.toolName, input: part.toolCall.input as unknown };
      let approved: boolean;
      try {
        const answer: unknown = await onApproval(request);
        approved = answer === true; // only an explicit true approves
      } catch {
        approved = false; // a failing or closed prompt is a "no"
      }
      run.approvals.push({ ...request, approved });
      responses.push({ type: 'tool-approval-response', approvalId: part.approvalId, approved, reason: approved ? 'Approved by a human reviewer' : 'Denied by a human reviewer; do not retry' });
    }
    messages.push({ role: 'tool', content: responses });
  }
  return run;
}

/** A tool-result part's output as the model saw it ({ type: 'content' | 'text' | 'json' | ... }) → plain text. */
export function modelOutputText(output: unknown): string {
  const o = output as { type?: string; value?: unknown; reason?: unknown } | null;
  if (o?.type === 'execution-denied') return `DENIED: ${typeof o.reason === 'string' ? o.reason : 'no reason given'}`;
  if (o?.type === 'content' && Array.isArray(o.value)) {
    return (o.value as Array<{ type: string; text?: string }>).map((c) => (c.type === 'text' ? (c.text ?? '') : `[${c.type}]`)).join('\n');
  }
  if (typeof o?.value === 'string') return o.value;
  return JSON.stringify(o?.value ?? output);
}
