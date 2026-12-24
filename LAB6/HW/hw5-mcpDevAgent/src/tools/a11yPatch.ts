import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import { createTwoFilesPatch } from 'diff';
import * as z from 'zod/v4';
import { ToolFailure, toPosix, type Workspace } from '../server/workspace.js';
import { guard, ok, type ToolContext } from './context.js';

export const PATCH_DIR = '.a11y-patches';

export interface PatchProposal {
  path: string;
  search: string;
  replace: string;
  reason: string;
  wcag: string;
}

export interface PatchResult {
  path: string;
  patchFile: string;
  diff: string;
  linesAdded: number;
  linesRemoved: number;
  reason: string;
  wcag: string;
  applied: false;
}

/** Project rules the replacement itself must not break (rules 1 and 3). */
const FORBIDDEN_IN_REPLACEMENT: ReadonlyArray<{ re: RegExp; why: string }> = [
  { re: /dangerouslySetInnerHTML|\.innerHTML\s*=|outerHTML|insertAdjacentHTML/, why: 'introduces an HTML-string sink (Project rule 3: XSS-safe rendering)' },
  { re: /<div\b[^>]*\bonClick=|<div\b[^>]*\bonclick=/i, why: 'introduces a clickable <div> (Project rule 1 / WCAG 2.1.1)' },
];

/**
 * MUTATING: writes a unified diff to .a11y-patches/ inside the workspace.
 * The source file itself is never modified; a human reviews and applies the
 * patch (git apply). Hosts must gate this tool behind explicit user approval.
 */
export async function proposeA11yPatch(ws: Workspace, proposal: PatchProposal): Promise<PatchResult> {
  const absolute = await ws.resolveExisting(proposal.path);
  if (ws.display(absolute).split('/')[0] === PATCH_DIR) throw new ToolFailure('OUTSIDE_WORKSPACE', 'Patches cannot target the patch directory');
  const original = await readFile(absolute, 'utf8');
  const crlf = original.includes('\r\n');
  // Models send LF; Windows checkouts are often CRLF. Match the file's line endings.
  const search = crlf && !proposal.search.includes('\r\n') ? proposal.search.replace(/\n/g, '\r\n') : proposal.search;
  const replace = crlf && !proposal.replace.includes('\r\n') ? proposal.replace.replace(/\n/g, '\r\n') : proposal.replace;

  const first = original.indexOf(search);
  if (first === -1) throw new ToolFailure('PATCH_NO_MATCH', `search text not found in ${proposal.path}; copy it exactly from the file`);
  if (original.indexOf(search, first + search.length) !== -1) throw new ToolFailure('PATCH_AMBIGUOUS', `search text occurs more than once in ${proposal.path}; include more surrounding context`);
  if (search === replace) throw new ToolFailure('PATCH_EMPTY', 'replace is identical to search');
  for (const rule of FORBIDDEN_IN_REPLACEMENT) {
    if (rule.re.test(replace) && !rule.re.test(search)) throw new ToolFailure('PATCH_REJECTED', `The replacement ${rule.why}`);
  }

  const updated = original.slice(0, first) + replace + original.slice(first + search.length);
  const display = ws.display(absolute);
  const diff = createTwoFilesPatch(`a/${display}`, `b/${display}`, original, updated, '', '', { context: 3 }).replace(/^=+\r?\n/m, '');
  const header = `# a11y patch proposal (not applied)\n# file: ${display}\n# wcag: ${proposal.wcag}\n# reason: ${proposal.reason.replace(/\r?\n/g, ' ')}\n# apply with: git apply ${PATCH_DIR}/<this file>\n`;

  const slug = path.basename(display).replace(/[^A-Za-z0-9.-]+/g, '-');
  const patchName = `${new Date().toISOString().replace(/[:.]/g, '-')}-${slug}-${randomUUID().slice(0, 8)}.patch`;
  const dir = ws.resolve(PATCH_DIR);
  await mkdir(dir, { recursive: true });
  const patchPath = path.join(dir, patchName);
  await writeFile(patchPath, header + diff, { encoding: 'utf8', flag: 'wx' });

  const body = diff.split(/\r?\n/);
  return {
    path: display,
    patchFile: toPosix(path.join(PATCH_DIR, patchName)),
    diff,
    linesAdded: body.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length,
    linesRemoved: body.filter((l) => l.startsWith('-') && !l.startsWith('---')).length,
    reason: proposal.reason,
    wcag: proposal.wcag,
    applied: false,
  };
}

const relPath = z.string().min(1).max(260).describe('Path relative to the workspace root, e.g. "." or "src/App.tsx"');

export const PatchInput = z
  .object({
    path: relPath,
    search: z.string().min(1).max(4000).describe('Exact text to replace; must occur exactly once in the file'),
    replace: z.string().max(4000).describe('Accessible replacement text'),
    reason: z.string().min(3).max(300).describe('Why the change is needed, shown to the human approver'),
    wcag: z.string().min(3).max(80).describe('WCAG 2.2 success criterion addressed, e.g. "4.1.2 Name, Role, Value"'),
  })
  .strict();
export const PatchOutput = z.object({
  path: z.string(),
  patchFile: z.string(),
  diff: z.string(),
  linesAdded: z.number().int().nonnegative(),
  linesRemoved: z.number().int().nonnegative(),
  reason: z.string(),
  wcag: z.string(),
  applied: z.literal(false),
});

/** Tool 3 of the HW5 contract: mutating, never autonomous (the agent gates it behind user approval). */
export function registerA11yPatchTool(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'propose_a11y_patch',
    {
      title: 'Propose an accessibility patch [MUTATING]',
      description:
        'MUTATING: writes a unified diff to .a11y-patches/ in the workspace (the source file is not changed). Requires explicit human approval before every call. Replace one exact, unique snippet with an accessible version.',
      inputSchema: PatchInput,
      outputSchema: PatchOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (input) =>
      guard(ctx.log, 'propose_a11y_patch', async () => {
        const result = await proposeA11yPatch(ctx.ws, input);
        ctx.log.info('propose_a11y_patch wrote a patch file', { patchFile: result.patchFile, path: result.path });
        return ok({ ...result }, `wrote ${result.patchFile} (+${result.linesAdded} -${result.linesRemoved}); not applied`);
      }),
  );
}
