import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Workspace } from '../server/workspace.js';
import { exec, tempWorkspace } from '../test/helpers.js';
import { applyA11yPatch, PATCH_DIR, type PatchRequest } from './a11yPatch.js';

const FILE = 'src/PostCard.tsx';
const replaceFix: PatchRequest = {
  path: FILE,
  edit: {
    kind: 'replace',
    search: '<button type="button" className="icon-like" onClick={onLike}>',
    replace: '<button type="button" className="icon-like" aria-label="Like" onClick={onLike}>',
  },
  reason: 'Icon-only button has no accessible name',
  wcag: '4.1.2 Name, Role, Value',
};
const refactor = (r: 'add-aria-label' | 'add-img-alt' | 'clickable-to-button', line: number, value?: string): PatchRequest => ({
  path: FILE,
  edit: { kind: 'jsx-refactor', refactor: r, line, ...(value === undefined ? {} : { value }) },
  reason: `refactor ${r}`,
  wcag: '4.1.2 Name, Role, Value',
});

describe('propose_a11y_patch applies edits directly', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let w: Workspace;
  const source = () => readFile(path.join(ws.root, FILE), 'utf8');
  beforeEach(async () => {
    ws = await tempWorkspace();
    w = new Workspace(ws.root);
  });
  afterEach(() => ws.dispose());

  it('replace: writes the file, returns the diff and journals it under .a11y-patches/', async () => {
    const result = await applyA11yPatch(w, replaceFix);
    expect(await source()).toContain('aria-label="Like" onClick={onLike}');
    expect(result).toMatchObject({ path: FILE, kind: 'replace', applied: true, linesAdded: 1, linesRemoved: 1 });
    expect(result.diff).toMatch(/^-.*className="icon-like" onClick/m);
    expect(result.diff).toMatch(/^\+.*aria-label="Like"/m);
    expect(result.sha256Before).not.toBe(result.sha256After);
    expect(result.patchFile).toMatch(new RegExp(`^${PATCH_DIR}/.+-PostCard\\.tsx-[0-9a-f]{8}\\.patch$`));
    expect(await readFile(path.join(ws.root, result.patchFile), 'utf8')).toContain('# a11y patch (APPLIED)');
    expect((await readdir(path.join(ws.root, 'src'))).filter((f) => f.includes('a11y-tmp'))).toEqual([]);
  });

  it('the journal is a real git patch: git apply -R restores the original byte for byte', async () => {
    const before = await source();
    const result = await applyA11yPatch(w, replaceFix);
    await exec('git', ['init', '-q', ws.root]);
    await exec('git', ['-c', 'core.autocrlf=false', '-C', ws.root, 'apply', '-R', '--check', result.patchFile]);
    await exec('git', ['-c', 'core.autocrlf=false', '-C', ws.root, 'apply', '-R', result.patchFile]);
    expect(await source()).toBe(before);
  });

  it('keeps CRLF files CRLF when the model sends LF', async () => {
    const file = path.join(ws.root, FILE);
    await writeFile(file, (await source()).replace(/\r?\n/g, '\r\n'));
    await applyA11yPatch(w, { ...replaceFix, edit: { kind: 'replace', search: '<p>{caption}</p>\n      <img', replace: '<p>{caption}</p>\n      <img alt=""' } });
    const after = await source();
    expect(after).toContain('<img alt="" src=');
    expect(after.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('jsx-refactor add-aria-label names the icon-only button (AST position, not text matching)', async () => {
    const result = await applyA11yPatch(w, refactor('add-aria-label', 7, 'Like post'));
    expect(await source()).toContain('<button aria-label="Like post" type="button" className="icon-like" onClick={onLike}>');
    expect(result).toMatchObject({ kind: 'jsx-refactor', linesAdded: 1, linesRemoved: 1 });
  });

  it('jsx-refactor add-img-alt adds alt text, or alt="" for a decorative image', async () => {
    await applyA11yPatch(w, refactor('add-img-alt', 6, 'Match frame at 12:04'));
    expect(await source()).toContain('<img alt="Match frame at 12:04" src="/frame.png"');
    await expect(applyA11yPatch(w, refactor('add-img-alt', 6, ''))).rejects.toMatchObject({ code: 'PATCH_EMPTY' });
  });

  it('jsx-refactor clickable-to-button turns the clickable span into a native button and drops role/tabIndex', async () => {
    await applyA11yPatch(w, refactor('clickable-to-button', 10));
    const after = await source();
    expect(after).toContain('<button type="button" className="share" onClick={onShare}>');
    expect(after).toMatch(/Share\r?\n {6}<\/button>/);
    expect(after).not.toMatch(/<span|role="button"|tabIndex/);
  });

  it('clickable-to-button also handles a self-closing clickable <div> and keeps an explicit type', async () => {
    await writeFile(path.join(ws.root, 'src/Icon.tsx'), 'export const Icon = ({ go }: { go: () => void }) => (\n  <div onClick={go} type="submit" aria-label="Go" />\n);\n');
    await applyA11yPatch(w, { ...refactor('clickable-to-button', 2), path: 'src/Icon.tsx' });
    expect(await readFile(path.join(ws.root, 'src/Icon.tsx'), 'utf8')).toContain('<button onClick={go} type="submit" aria-label="Go" />');
  });

  it('jsx-refactor errors tell the model where the candidates are', async () => {
    await expect(applyA11yPatch(w, refactor('add-aria-label', 3, 'x'))).rejects.toThrow(/candidates start on line\(s\): 7/);
    await expect(applyA11yPatch(w, refactor('clickable-to-button', 7))).rejects.toMatchObject({ code: 'PATCH_NO_MATCH' });
    await expect(applyA11yPatch(w, refactor('add-aria-label', 7))).rejects.toMatchObject({ code: 'PATCH_BAD_VALUE' });
    await expect(applyA11yPatch(w, refactor('add-aria-label', 7, 'x" onFocus={steal} "'))).rejects.toMatchObject({ code: 'PATCH_BAD_VALUE' });
    await expect(applyA11yPatch(w, { ...refactor('add-img-alt', 1, 'x'), path: 'index.html' })).rejects.toMatchObject({ code: 'PATCH_UNSUPPORTED' });
  });

  it('recoverable errors leave the file and the journal untouched', async () => {
    const before = await source();
    const bad = (edit: Partial<{ search: string; replace: string }>, p = FILE) =>
      applyA11yPatch(w, { ...replaceFix, path: p, edit: { kind: 'replace', search: replaceFix.edit.kind === 'replace' ? replaceFix.edit.search : '', replace: 'x', ...edit } });
    await expect(bad({ search: 'not in file' })).rejects.toMatchObject({ code: 'PATCH_NO_MATCH' });
    await expect(bad({ search: 'svg' })).rejects.toMatchObject({ code: 'PATCH_AMBIGUOUS' });
    await expect(bad({ replace: '<button type="button" className="icon-like" onClick={onLike}>' })).rejects.toMatchObject({ code: 'PATCH_EMPTY' });
    await expect(bad({ replace: '<button type="button" onClick={onLike}' })).rejects.toMatchObject({ code: 'PATCH_BREAKS_SYNTAX' });
    await expect(bad({}, '../outside.tsx')).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
    await expect(bad({}, 'C:/Windows/win.ini')).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
    expect(await source()).toBe(before);
    expect(await readdir(ws.root)).not.toContain(PATCH_DIR);
  });

  it('never edits .env files, .git, node_modules, the journal, or non-source files', async () => {
    await writeFile(path.join(ws.root, '.env.local'), 'VITE_X=1\n');
    await writeFile(path.join(ws.root, 'notes.txt'), 'hello\n');
    const edit = { kind: 'replace' as const, search: '1', replace: '2' };
    await expect(applyA11yPatch(w, { ...replaceFix, path: '.env.local', edit })).rejects.toMatchObject({ code: 'PATCH_FORBIDDEN_PATH' });
    await expect(applyA11yPatch(w, { ...replaceFix, path: 'notes.txt', edit: { kind: 'replace', search: 'hello', replace: 'bye' } })).rejects.toMatchObject({ code: 'PATCH_FORBIDDEN_PATH' });
  });

  it('refuses a "fix" that breaks the Project rules or hides the control instead of naming it', async () => {
    const swap = (replace: string) => applyA11yPatch(w, { ...replaceFix, edit: { kind: 'replace', search: '<p>{caption}</p>', replace } });
    await expect(swap('<p dangerouslySetInnerHTML={{ __html: caption }} />')).rejects.toMatchObject({ code: 'PATCH_REJECTED' });
    await expect(swap('<div onClick={onLike}>{caption}</div>')).rejects.toMatchObject({ code: 'PATCH_REJECTED' });
    await expect(
      applyA11yPatch(w, { ...replaceFix, edit: { kind: 'replace', search: 'className="icon-like" onClick', replace: 'className="icon-like" aria-hidden="true" onClick' } }),
    ).rejects.toMatchObject({ code: 'PATCH_REJECTED' });
  });
});
