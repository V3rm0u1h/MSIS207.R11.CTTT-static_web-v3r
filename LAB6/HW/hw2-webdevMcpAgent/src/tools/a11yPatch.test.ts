import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Workspace } from '../server/workspace.js';
import { exec, tempWorkspace } from '../test/helpers.js';
import { PATCH_DIR, proposeA11yPatch } from './a11yPatch.js';

const fix = {
  path: 'src/PostCard.tsx',
  search: '<button type="button" className="icon-like" onClick={onLike}>',
  replace: '<button type="button" className="icon-like" aria-label="Like" onClick={onLike}>',
  reason: 'Icon-only button has no accessible name',
  wcag: '4.1.2 Name, Role, Value',
};

describe('propose_a11y_patch', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  beforeEach(async () => {
    ws = await tempWorkspace();
  });
  afterEach(() => ws.dispose());

  it('writes a unified diff under .a11y-patches/ and leaves the source file unchanged', async () => {
    const source = path.join(ws.root, fix.path);
    const before = await readFile(source, 'utf8');
    const result = await proposeA11yPatch(new Workspace(ws.root), fix);
    expect(await readFile(source, 'utf8')).toBe(before);
    expect(result).toMatchObject({ path: 'src/PostCard.tsx', applied: false, linesAdded: 1, linesRemoved: 1 });
    expect(result.patchFile).toMatch(new RegExp(`^${PATCH_DIR}/.+-PostCard\\.tsx-[0-9a-f]{8}\\.patch$`));
    expect(result.diff).toContain('--- a/src/PostCard.tsx');
    expect(result.diff).toContain('+++ b/src/PostCard.tsx');
    expect(result.diff).toMatch(/^-.*className="icon-like" onClick/m);
    expect(result.diff).toMatch(/^\+.*aria-label="Like"/m);
    expect(await readFile(path.join(ws.root, result.patchFile), 'utf8')).toContain('# wcag: 4.1.2 Name, Role, Value');
  });

  it('the patch file is a valid git patch that applies cleanly', async () => {
    const result = await proposeA11yPatch(new Workspace(ws.root), fix);
    await exec('git', ['init', '-q', ws.root]);
    await exec('git', ['-C', ws.root, 'apply', '--check', result.patchFile]);
    await exec('git', ['-C', ws.root, 'apply', result.patchFile]);
    expect(await readFile(path.join(ws.root, fix.path), 'utf8')).toContain('aria-label="Like"');
  });

  it('matches CRLF files when the model sends LF', async () => {
    const file = path.join(ws.root, fix.path);
    await writeFile(file, (await readFile(file, 'utf8')).replace(/\r?\n/g, '\r\n'));
    const result = await proposeA11yPatch(new Workspace(ws.root), fix);
    expect(result.linesAdded).toBe(1);
  });

  it('recoverable errors: no match, ambiguous match, identical replacement, escape attempts', async () => {
    const w = new Workspace(ws.root);
    await expect(proposeA11yPatch(w, { ...fix, search: 'not in file' })).rejects.toMatchObject({ code: 'PATCH_NO_MATCH' });
    await expect(proposeA11yPatch(w, { ...fix, search: 'svg' })).rejects.toMatchObject({ code: 'PATCH_AMBIGUOUS' });
    await expect(proposeA11yPatch(w, { ...fix, replace: fix.search })).rejects.toMatchObject({ code: 'PATCH_EMPTY' });
    await expect(proposeA11yPatch(w, { ...fix, path: '../outside.tsx' })).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
    await expect(proposeA11yPatch(w, { ...fix, path: 'C:/Windows/win.ini' })).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
    expect(await readdir(ws.root)).not.toContain(PATCH_DIR);
  });

  it('refuses a "fix" that breaks the Project rules (XSS sink, clickable div)', async () => {
    const w = new Workspace(ws.root);
    await expect(proposeA11yPatch(w, { ...fix, replace: '<div dangerouslySetInnerHTML={{ __html: caption }} />' })).rejects.toMatchObject({ code: 'PATCH_REJECTED' });
    await expect(proposeA11yPatch(w, { ...fix, replace: '<div className="icon-like" onClick={onLike}>' })).rejects.toMatchObject({ code: 'PATCH_REJECTED' });
  });
});
