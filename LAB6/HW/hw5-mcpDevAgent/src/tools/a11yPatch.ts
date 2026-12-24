import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from '@babel/parser';
import type { McpServer } from '@modelcontextprotocol/server';
import { createTwoFilesPatch } from 'diff';
import * as z from 'zod/v4';
import { ToolFailure, toPosix, type Workspace } from '../server/workspace.js';
import { guard, ok, type ToolContext } from './context.js';

/** Journal of every applied change (one reversible diff per call). */
export const PATCH_DIR = '.a11y-patches';

const EDITABLE = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs', '.html', '.htm', '.css']);
const JS_LIKE = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs']);
const OFF_LIMITS = /^(?:\.git|node_modules|\.a11y-patches)(?:\/|$)|(?:^|\/)\.env(?:\.|$)/;

export const JSX_REFACTORS = ['add-aria-label', 'add-img-alt', 'clickable-to-button'] as const;
export type JsxRefactor = (typeof JSX_REFACTORS)[number];

export type PatchEdit =
  | { kind: 'replace'; search: string; replace: string }
  | { kind: 'jsx-refactor'; refactor: JsxRefactor; line: number; value?: string | undefined };

export interface PatchRequest {
  path: string;
  edit: PatchEdit;
  reason: string;
  wcag: string;
}

export interface PatchResult {
  path: string;
  kind: PatchEdit['kind'];
  diff: string;
  linesAdded: number;
  linesRemoved: number;
  reason: string;
  wcag: string;
  applied: true;
  /** Journal copy of the diff; `git apply -R <patchFile>` reverts the change. */
  patchFile: string;
  sha256Before: string;
  sha256After: string;
}

/** Project rules the new code itself must not break (rules 1 and 3), and fake "fixes". */
const FORBIDDEN_IN_RESULT: ReadonlyArray<{ re: RegExp; why: string }> = [
  { re: /dangerouslySetInnerHTML|\.innerHTML\s*=|outerHTML|insertAdjacentHTML/, why: 'introduces an HTML-string sink (Project rule 3: XSS-safe rendering)' },
  { re: /<div\b[^>]*\bonClick=|<div\b[^>]*\bonclick=/i, why: 'introduces a clickable <div> (Project rule 1 / WCAG 2.1.1)' },
  { re: /<(?:button|a|input|select|textarea)\b[^>]*\baria-hidden=(?:"true"|\{true\})/i, why: 'hides an interactive control from assistive technology instead of naming it (WCAG 4.1.2)' },
];

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

// ---------- JSX refactors (AST positions from @babel/parser) ----------

interface Node {
  type: string;
  start: number;
  end: number;
  loc: { start: { line: number } };
  [key: string]: unknown;
}
interface Splice {
  start: number;
  end: number;
  text: string;
}

function parseJs(code: string, recover: boolean): Node {
  return parse(code, { sourceType: 'module', errorRecovery: recover, plugins: ['typescript', 'jsx'] }) as unknown as Node;
}

function* walk(node: unknown): Generator<Node> {
  if (Array.isArray(node)) {
    for (const child of node) yield* walk(child);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  const n = node as Node;
  if (typeof n.type === 'string') yield n;
  for (const [key, value] of Object.entries(n)) {
    if (key === 'loc' || key === 'extra' || key === 'comments' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') continue;
    if (value !== null && typeof value === 'object') yield* walk(value);
  }
}

const tagName = (opening: Node) => {
  const name = opening.name as Node & { name?: unknown };
  return name.type === 'JSXIdentifier' && typeof name.name === 'string' ? name.name : null;
};
const attrs = (opening: Node) => (opening.attributes as Node[]).filter((a) => a.type === 'JSXAttribute');
const attrName = (a: Node) => {
  const n = a.name as Node & { name?: unknown };
  return typeof n.name === 'string' ? n.name : '';
};
const findAttr = (opening: Node, name: string) => attrs(opening).find((a) => attrName(a) === name);
const attrString = (a: Node | undefined) => {
  const v = a?.value as (Node & { value?: unknown }) | null | undefined;
  return v?.type === 'StringLiteral' && typeof v.value === 'string' ? v.value : null;
};
const attrNumber = (a: Node | undefined) => {
  const v = a?.value as Node | null | undefined;
  const e = v?.type === 'JSXExpressionContainer' ? (v.expression as Node & { value?: unknown }) : null;
  return e?.type === 'NumericLiteral' && typeof e.value === 'number' ? e.value : null;
};

/** Removes an attribute together with the whitespace in front of it. */
function removeAttr(code: string, a: Node): Splice {
  let start = a.start;
  while (start > 0 && /\s/.test(code[start - 1] ?? '')) start--;
  return { start, end: a.end, text: '' };
}

const TARGET: Record<JsxRefactor, ReadonlySet<string>> = {
  'add-aria-label': new Set(['button', 'a', 'input', 'select', 'textarea', 'svg', 'nav', 'section', 'form', 'iframe']),
  'add-img-alt': new Set(['img']),
  'clickable-to-button': new Set(['div', 'span']),
};
const SAFE_TEXT = /^[^"{}<>\r\n\\]*$/;

export function planJsxRefactor(code: string, refactor: JsxRefactor, line: number, value: string | undefined): Splice[] {
  let ast: Node;
  try {
    ast = parseJs(code, false);
  } catch (error) {
    throw new ToolFailure('PATCH_UNPARSABLE', `The file does not parse as TS/JSX, so a jsx-refactor cannot be planned: ${error instanceof Error ? error.message : String(error)}`);
  }
  const wanted = TARGET[refactor];
  const elements = [...walk(ast)].filter((n) => n.type === 'JSXElement' && wanted.has(tagName(n.openingElement as Node) ?? ''));
  const onLine = elements.filter((el) => el.loc.start.line === line);
  if (onLine.length === 0) {
    const lines = [...new Set(elements.map((el) => el.loc.start.line))];
    throw new ToolFailure('PATCH_NO_MATCH', `No <${[...wanted].join('|')}> element starts on line ${line}; candidates start on line(s): ${lines.join(', ') || 'none'}`);
  }
  if (onLine.length > 1) throw new ToolFailure('PATCH_AMBIGUOUS', `More than one matching element starts on line ${line}; use the replace edit instead`);
  const element = onLine[0] as Node;
  const opening = element.openingElement as Node;
  const name = opening.name as Node;

  if (refactor === 'add-aria-label' || refactor === 'add-img-alt') {
    const attr = refactor === 'add-aria-label' ? 'aria-label' : 'alt';
    if (value === undefined || !SAFE_TEXT.test(value)) throw new ToolFailure('PATCH_BAD_VALUE', `${refactor} needs a plain-text value without quotes, braces, angle brackets or newlines`);
    if (attr === 'aria-label' && value.trim() === '') throw new ToolFailure('PATCH_BAD_VALUE', 'An aria-label must not be empty');
    if (value.length > 150) throw new ToolFailure('PATCH_BAD_VALUE', 'Keep the text under 150 characters');
    const existing = findAttr(opening, attr) ?? (attr === 'aria-label' ? findAttr(opening, 'aria-labelledby') : undefined);
    if (existing) throw new ToolFailure('PATCH_EMPTY', `<${tagName(opening) ?? '?'}> on line ${line} already has ${attrName(existing)}`);
    return [{ start: name.end, end: name.end, text: ` ${attr}="${value}"` }];
  }

  // clickable-to-button: a clickable <div>/<span> becomes a native <button>, focusable and keyboard-operable (WCAG 2.1.1, 4.1.2).
  if (!findAttr(opening, 'onClick')) throw new ToolFailure('PATCH_NO_MATCH', `<${tagName(opening) ?? '?'}> on line ${line} has no onClick; nothing to convert`);
  const splices: Splice[] = [{ start: name.start, end: name.end, text: 'button' }];
  if (!findAttr(opening, 'type')) splices.push({ start: name.end, end: name.end, text: ' type="button"' });
  const role = findAttr(opening, 'role');
  if (role && attrString(role) === 'button') splices.push(removeAttr(code, role));
  const tabIndex = findAttr(opening, 'tabIndex');
  if (tabIndex && attrNumber(tabIndex) === 0) splices.push(removeAttr(code, tabIndex));
  const closing = element.closingElement as Node | null;
  if (closing) {
    const closingName = closing.name as Node;
    splices.push({ start: closingName.start, end: closingName.end, text: 'button' });
  }
  return splices;
}

function applySplices(code: string, splices: readonly Splice[]): string {
  let out = code;
  for (const s of [...splices].sort((a, b) => b.start - a.start)) out = out.slice(0, s.start) + s.text + out.slice(s.end);
  return out;
}

function applyReplace(original: string, file: string, search: string, replace: string): string {
  const crlf = original.includes('\r\n');
  // Models send LF; Windows checkouts are often CRLF. Match the file's line endings.
  const s = crlf && !search.includes('\r\n') ? search.replace(/\n/g, '\r\n') : search;
  const r = crlf && !replace.includes('\r\n') ? replace.replace(/\n/g, '\r\n') : replace;
  const first = original.indexOf(s);
  if (first === -1) throw new ToolFailure('PATCH_NO_MATCH', `search text not found in ${file}; copy it exactly from the file`);
  if (original.indexOf(s, first + s.length) !== -1) throw new ToolFailure('PATCH_AMBIGUOUS', `search text occurs more than once in ${file}; include more surrounding context`);
  return original.slice(0, first) + r + original.slice(first + s.length);
}

/** Lines the change adds, for the Project-rule check (only new code is judged). */
function addedLines(diff: string): string {
  return diff
    .split(/\r?\n/)
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1))
    .join('\n');
}

/**
 * MUTATING: applies one accessibility edit directly to a workspace file
 * (atomic write), journals the diff under .a11y-patches/ and returns it.
 * Hosts must never run this autonomously: the agent gates every call behind
 * `toolApproval: 'user-approval'`.
 */
export async function applyA11yPatch(ws: Workspace, request: PatchRequest): Promise<PatchResult> {
  const absolute = await ws.resolveExisting(request.path);
  const display = ws.display(absolute);
  if (OFF_LIMITS.test(display)) throw new ToolFailure('PATCH_FORBIDDEN_PATH', `${display} is off-limits (.git, node_modules, the patch journal and .env files are never edited)`);
  const ext = path.extname(display).toLowerCase();
  if (!EDITABLE.has(ext)) throw new ToolFailure('PATCH_FORBIDDEN_PATH', `Only source files (${[...EDITABLE].join(', ')}) can be patched, not ${display}`);

  const original = await readFile(absolute, 'utf8');
  const { edit } = request;
  let updated: string;
  if (edit.kind === 'replace') {
    updated = applyReplace(original, display, edit.search, edit.replace);
  } else {
    if (!JS_LIKE.has(ext)) throw new ToolFailure('PATCH_UNSUPPORTED', `jsx-refactor works on JS/TS/JSX files; use the replace edit for ${display}`);
    updated = applySplices(original, planJsxRefactor(original, edit.refactor, edit.line, edit.value));
  }
  if (updated === original) throw new ToolFailure('PATCH_EMPTY', 'The edit does not change the file');

  const diff = createTwoFilesPatch(`a/${display}`, `b/${display}`, original, updated, '', '', { context: 3 }).replace(/^=+\r?\n/m, '');
  const added = addedLines(diff);
  for (const rule of FORBIDDEN_IN_RESULT) {
    if (rule.re.test(added)) throw new ToolFailure('PATCH_REJECTED', `The change ${rule.why}`);
  }
  if (JS_LIKE.has(ext)) {
    let parsedBefore = true;
    try {
      parseJs(original, false);
    } catch {
      parsedBefore = false;
    }
    if (parsedBefore) {
      try {
        parseJs(updated, false);
      } catch (error) {
        throw new ToolFailure('PATCH_BREAKS_SYNTAX', `The edited file would no longer parse: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  // Refuse to clobber a concurrent edit made while this call was planning.
  if ((await readFile(absolute, 'utf8')) !== original) throw new ToolFailure('PATCH_STALE', `${display} changed while the patch was being prepared; re-read it and retry`);
  const temp = `${absolute}.${randomUUID().slice(0, 8)}.a11y-tmp`;
  try {
    await writeFile(temp, updated, { encoding: 'utf8', flag: 'wx' });
    await rename(temp, absolute);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }

  const slug = path.basename(display).replace(/[^A-Za-z0-9.-]+/g, '-');
  const patchName = `${new Date().toISOString().replace(/[:.]/g, '-')}-${slug}-${randomUUID().slice(0, 8)}.patch`;
  await mkdir(ws.resolve(PATCH_DIR), { recursive: true });
  const header = `# a11y patch (APPLIED)\n# file: ${display}\n# wcag: ${request.wcag}\n# reason: ${request.reason.replace(/\r?\n/g, ' ')}\n# revert with: git apply -R ${PATCH_DIR}/${patchName}\n`;
  await writeFile(path.join(ws.resolve(PATCH_DIR), patchName), header + diff, { encoding: 'utf8', flag: 'wx' });

  const body = diff.split(/\r?\n/);
  return {
    path: display,
    kind: edit.kind,
    diff,
    linesAdded: body.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length,
    linesRemoved: body.filter((l) => l.startsWith('-') && !l.startsWith('---')).length,
    reason: request.reason,
    wcag: request.wcag,
    applied: true,
    patchFile: toPosix(path.join(PATCH_DIR, patchName)),
    sha256Before: sha256(original),
    sha256After: sha256(updated),
  };
}

const relPath = z.string().min(1).max(260).describe('Path relative to the workspace root, e.g. "src/App.tsx"');

export const PatchEditSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('replace'),
      search: z.string().min(1).max(4000).describe('Exact text to replace; must occur exactly once in the file'),
      replace: z.string().max(4000).describe('Accessible replacement text'),
    })
    .strict(),
  z
    .object({
      kind: z.literal('jsx-refactor'),
      refactor: z.enum(JSX_REFACTORS).describe('add-aria-label (icon button/link), add-img-alt (<img>), clickable-to-button (clickable <div>/<span> → native <button type="button">)'),
      line: z.number().int().positive().describe('1-based line where the target JSX element starts'),
      value: z.string().max(150).optional().describe('Text for add-aria-label / add-img-alt ("" marks a decorative image)'),
    })
    .strict(),
]);

export const PatchInput = z
  .object({
    path: relPath,
    edit: PatchEditSchema,
    reason: z.string().min(3).max(300).describe('Why the change is needed, shown to the human approver'),
    wcag: z.string().min(3).max(80).describe('WCAG 2.2 success criterion addressed, e.g. "4.1.2 Name, Role, Value"'),
  })
  .strict();
export const PatchOutput = z.object({
  path: z.string(),
  kind: z.enum(['replace', 'jsx-refactor']),
  diff: z.string(),
  linesAdded: z.number().int().nonnegative(),
  linesRemoved: z.number().int().nonnegative(),
  reason: z.string(),
  wcag: z.string(),
  applied: z.literal(true),
  patchFile: z.string(),
  sha256Before: z.string(),
  sha256After: z.string(),
});

/** Tool 3 of the HW5 contract: mutating, BLOCKED from autonomous execution (the agent requires user approval). */
export function registerA11yPatchTool(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'propose_a11y_patch',
    {
      title: 'Apply an accessibility patch [MUTATING, needs human approval]',
      description:
        'MUTATING: applies one accessibility fix directly to a repository source file and returns the diff. Either an exact unique search/replace, or an AST jsx-refactor (add-aria-label, add-img-alt, clickable-to-button). Requires explicit human approval before every call; never retry a denied call.',
      inputSchema: PatchInput,
      outputSchema: PatchOutput,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (input) =>
      guard(ctx.log, 'propose_a11y_patch', async () => {
        const result = await applyA11yPatch(ctx.ws, input);
        ctx.log.info('propose_a11y_patch applied a change', { path: result.path, kind: result.kind, patchFile: result.patchFile });
        return ok({ ...result }, `applied to ${result.path} (+${result.linesAdded} -${result.linesRemoved}); journal ${result.patchFile}`);
      }),
  );
}
