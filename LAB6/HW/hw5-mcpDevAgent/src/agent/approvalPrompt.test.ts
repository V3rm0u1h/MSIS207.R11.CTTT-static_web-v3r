import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { describeRequest, terminalApproval } from './approvalPrompt.js';

const request = {
  approvalId: 'a1',
  toolName: 'propose_a11y_patch',
  input: { path: 'src/PostCard.tsx', edit: { kind: 'replace', search: '<button>', replace: '<button aria-label="Like">' }, reason: 'no name', wcag: '4.1.2' },
};

async function answer(text: string | null, interactive = true): Promise<{ approved: boolean; shown: string }> {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = '';
  output.on('data', (c: Buffer) => (shown += c.toString('utf8')));
  const pending = terminalApproval({ input, output, interactive })(request);
  if (text === null) input.end();
  else input.write(`${text}\n`);
  return { approved: await pending, shown };
}

describe('terminal approval prompt', () => {
  it('shows the exact file, replacement, reason and WCAG criterion before asking', () => {
    const shown = describeRequest(request);
    for (const part of ['APPROVAL REQUIRED: propose_a11y_patch', 'src/PostCard.tsx', '<button aria-label="Like">', 'no name', '4.1.2', 'written to the file immediately']) expect(shown).toContain(part);
  });

  it('shows a jsx-refactor with its target line and text', () => {
    const shown = describeRequest({ ...request, input: { ...request.input, edit: { kind: 'jsx-refactor', refactor: 'add-aria-label', line: 7, value: 'Like post' } } });
    expect(shown).toContain('jsx-refactor: add-aria-label on line 7 with "Like post"');
  });

  it.each(['y', 'Y', 'yes', ' YES '])('approves only on an explicit yes (%j)', async (t) => {
    expect((await answer(t)).approved).toBe(true);
  });

  it.each(['', 'n', 'no', 'sure', 'yy', 'y please'])('denies anything else (%j)', async (t) => {
    expect((await answer(t)).approved).toBe(false);
  });

  it('denies when stdin closes without an answer', async () => {
    expect((await answer(null)).approved).toBe(false);
  });

  it('denies without asking when stdin is not interactive (CI, pipes)', async () => {
    const { approved, shown } = await answer('y', false);
    expect(approved).toBe(false);
    expect(shown).toContain('stdin is not interactive: denied');
  });
});
