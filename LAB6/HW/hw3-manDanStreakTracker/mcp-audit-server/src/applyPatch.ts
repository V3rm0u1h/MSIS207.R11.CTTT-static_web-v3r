import { readFile, writeFile } from 'node:fs/promises';
import { applyPatch as applyUnifiedDiff, parsePatch } from 'diff';
import { ToolFailure, type Workspace } from './workspace';

/** Sinks a patch may never introduce (Project Rule 3: XSS-safe rendering). */
const FORBIDDEN = /dangerouslySetInnerHTML|\.innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML|document\.write\(/;

export interface PatchResult {
  path: string;
  linesAdded: number;
  linesRemoved: number;
  applied: true;
}

/**
 * MUTATING: applies one unified diff to one workspace file. The diff must
 * apply cleanly (no fuzz) and must not add an XSS sink; otherwise nothing is
 * written. The QA agent may only call this after a human approved it.
 */
export async function applyPatch(ws: Workspace, relPath: string, diff: string): Promise<PatchResult> {
  const file = ws.resolve(relPath);
  let patches: ReturnType<typeof parsePatch>;
  try {
    patches = parsePatch(diff);
  } catch (error) {
    // A malformed hunk header is the model's mistake, not a server fault: say so, so it can regenerate.
    throw new ToolFailure('PATCH_INVALID', `Malformed unified diff: ${error instanceof Error ? error.message : String(error)}`);
  }
  const [patch] = patches;
  if (patches.length !== 1 || !patch || patch.hunks.length === 0) throw new ToolFailure('PATCH_INVALID', 'Send exactly one unified diff with at least one hunk');
  const added = patch.hunks.flatMap((h) => h.lines.filter((l) => l.startsWith('+')).map((l) => l.slice(1)));
  if (added.some((l) => FORBIDDEN.test(l))) throw new ToolFailure('PATCH_REJECTED', 'The patch adds an HTML injection sink (Project Rule 3)');
  const original = await readFile(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const next = applyUnifiedDiff(original.replace(/\r\n/g, '\n'), patch, { fuzzFactor: 0 });
  if (next === false) throw new ToolFailure('PATCH_NO_MATCH', `The diff does not apply cleanly to ${relPath}; re-read the file and regenerate it`);
  await writeFile(file, eol === '\n' ? next : next.replace(/\n/g, eol), 'utf8');
  return {
    path: ws.display(file),
    linesAdded: added.length,
    linesRemoved: patch.hunks.reduce((n, h) => n + h.lines.filter((l) => l.startsWith('-')).length, 0),
    applied: true,
  };
}
