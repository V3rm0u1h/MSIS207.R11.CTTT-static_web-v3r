import type { ModelMessage, ToolApprovalResponse } from 'ai';
import type { createQaAgent } from './qaAgent.js';

export interface ApprovalRequest {
  approvalId: string;
  toolName: string;
  input: unknown;
}

/** Called for every pending approval. Resolve true to let the tool run. */
export type ApprovalHandler = (request: ApprovalRequest) => Promise<boolean>;

export interface QaRunResult {
  text: string;
  totalSteps: number;
  rounds: number;
  approvals: Array<ApprovalRequest & { approved: boolean }>;
  toolCalls: string[];
}

/** One user turn may need a few approval round-trips; cap them so the total stays bounded. */
export const MAX_APPROVAL_ROUNDS = 3;

export async function runWithApprovals(
  agent: ReturnType<typeof createQaAgent>,
  prompt: string,
  onApproval: ApprovalHandler,
): Promise<QaRunResult> {
  const messages: ModelMessage[] = [{ role: 'user', content: prompt }];
  const approvals: QaRunResult['approvals'] = [];
  const toolCalls: string[] = [];
  let totalSteps = 0;
  let text = '';

  for (let round = 1; round <= MAX_APPROVAL_ROUNDS; round += 1) {
    const result = await agent.generate({ messages });
    totalSteps += result.steps.length;
    text = result.text;
    for (const step of result.steps) for (const call of step.toolCalls) toolCalls.push(call.toolName);
    messages.push(...result.responseMessages);

    const pending = result.content.filter(
      (part): part is Extract<typeof part, { type: 'tool-approval-request' }> =>
        part.type === 'tool-approval-request' && !part.isAutomatic,
    );
    if (pending.length === 0) return { text, totalSteps, rounds: round, approvals, toolCalls };

    const responses: ToolApprovalResponse[] = [];
    for (const part of pending) {
      const request = { approvalId: part.approvalId, toolName: part.toolCall.toolName, input: part.toolCall.input };
      const approved = await onApproval(request);
      approvals.push({ ...request, approved });
      responses.push({
        type: 'tool-approval-response',
        approvalId: part.approvalId,
        approved,
        reason: approved ? 'Approved by human reviewer' : 'Denied by human reviewer; do not retry',
      });
    }
    messages.push({ role: 'tool', content: responses });
  }
  return { text, totalSteps, rounds: MAX_APPROVAL_ROUNDS, approvals, toolCalls };
}
