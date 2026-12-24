import { createInterface } from 'node:readline/promises';
import type { Readable, Writable } from 'node:stream';
import type { ApprovalHandler, ApprovalRequest } from './runWithApprovals.js';

/** What the human sees before deciding: the exact tool input, nothing summarised away. */
export function describeRequest({ toolName, input }: ApprovalRequest): string {
  const lines = [`\n=== APPROVAL REQUIRED: ${toolName} (mutating) ===`];
  if (typeof input === 'object' && input !== null) {
    const i = input as Record<string, unknown>;
    if (typeof i.path === 'string') lines.push(`file:    ${i.path}`);
    if (typeof i.wcag === 'string') lines.push(`wcag:    ${i.wcag}`);
    if (typeof i.reason === 'string') lines.push(`reason:  ${i.reason}`);
    const edit = typeof i.edit === 'object' && i.edit !== null ? (i.edit as Record<string, unknown>) : {};
    if (edit.kind === 'replace') {
      if (typeof edit.search === 'string') lines.push('--- replace this:', edit.search);
      if (typeof edit.replace === 'string') lines.push('+++ with this:', edit.replace);
    } else if (edit.kind === 'jsx-refactor') {
      lines.push(`jsx-refactor: ${String(edit.refactor)} on line ${String(edit.line)}${typeof edit.value === 'string' ? ` with "${edit.value}"` : ''}`);
    } else {
      lines.push(JSON.stringify(i.edit));
    }
    lines.push('This change is written to the file immediately if you approve.');
  } else {
    lines.push(JSON.stringify(input));
  }
  return lines.join('\n');
}

/**
 * Interactive approval on the terminal. Only an explicit "y" or "yes" approves;
 * Enter, anything else, a closed stream or a non-interactive stdin is a "no".
 * Prompts go to stderr so stdout stays clean for the report.
 */
export function terminalApproval({ input = process.stdin, output = process.stderr, interactive = Boolean(process.stdin.isTTY) }: { input?: Readable; output?: Writable; interactive?: boolean } = {}): ApprovalHandler {
  return async (request) => {
    output.write(`${describeRequest(request)}\n`);
    if (!interactive) {
      output.write('stdin is not interactive: denied (approval needs a human at a terminal)\n');
      return false;
    }
    const rl = createInterface({ input, output, terminal: false });
    // rl.question() never settles if the stream ends first (Ctrl+D, closed pipe):
    // race it against 'close' so a vanished human is a "no", not a hung agent.
    const closed = new Promise<null>((resolve) => rl.once('close', () => resolve(null)));
    try {
      const answer = await Promise.race([rl.question('Approve applying this change to the repository? [y/N] '), closed]);
      return answer !== null && /^(y|yes)$/i.test(answer.trim());
    } catch {
      return false;
    } finally {
      rl.close();
    }
  };
}
