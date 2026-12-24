import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPatch } from './applyPatch';
import { auditWcag, routeUrl } from './auditWcag';
import { checkEnvLeaks } from './checkEnvLeaks';
import { BROWSER_CHANNEL, FAKE, FIXTURE, plantLeaks, put, serveStatic, tempWorkspace } from './testkit';
import { ToolFailure, Workspace } from './workspace';

describe('check_env_leaks', () => {
  it('finds each planted key and the Heroku URL, redacts values and skips node_modules', async () => {
    const ws = await tempWorkspace();
    try {
      await plantLeaks(ws.root);
      const report = await checkEnvLeaks(new Workspace(ws.root), '.');
      expect(report.findings.map((f) => `${f.rule}@${f.file}:${f.line}`)).toEqual([
        'secret-in-client-env@.env.production:1',
        'anthropic-api-key@src/agent.ts:1',
        'github-token@src/deploy.sh:1',
        'aws-access-key-id@src/legacy.ts:1',
        'heroku-url@src/legacy.ts:2',
      ]);
      const text = JSON.stringify(report);
      for (const secret of [FAKE.aws, FAKE.github, FAKE.anthropic, 'abc123']) expect(text).not.toContain(secret);
      expect(report.clean).toBe(false);
    } finally {
      await ws.dispose();
    }
  });

  it('reports clean for the fixture and refuses paths outside the workspace', async () => {
    const ws = await tempWorkspace();
    try {
      const w = new Workspace(ws.root);
      expect((await checkEnvLeaks(w, 'src')).clean).toBe(true);
      await expect(checkEnvLeaks(w, '..')).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
      await expect(checkEnvLeaks(w, path.join(ws.root, 'src'))).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
      await expect(checkEnvLeaks(w, 'nope')).rejects.toBeInstanceOf(ToolFailure);
      await expect(checkEnvLeaks(w, 'index.html')).rejects.toMatchObject({ code: 'NOT_A_DIRECTORY' });
    } finally {
      await ws.dispose();
    }
  });

  it('this repository itself has no leaked credentials or Heroku URLs (AGENTS.md forbidden patterns)', async () => {
    const report = await checkEnvLeaks(new Workspace(path.resolve(FIXTURE, '..', '..')), '.');
    expect(report.findings).toEqual([]);
  });
});

describe('apply_patch', () => {
  const diff = (from: string, to: string) => ['--- a/src/ReactionCard.tsx', '+++ b/src/ReactionCard.tsx', '@@ -5,1 +5,1 @@', `-${from}`, `+${to}`, ''].join('\n');

  it('applies a clean unified diff to the file', async () => {
    const ws = await tempWorkspace();
    try {
      const result = await applyPatch(new Workspace(ws.root), 'src/ReactionCard.tsx', diff('      <img src={src} />', '      <img src={src} alt={caption} />'));
      expect(result).toEqual({ path: 'src/ReactionCard.tsx', linesAdded: 1, linesRemoved: 1, applied: true });
      expect(await readFile(path.join(ws.root, 'src/ReactionCard.tsx'), 'utf8')).toContain('<img src={src} alt={caption} />');
    } finally {
      await ws.dispose();
    }
  });

  it('writes nothing for a stale diff, an XSS sink, garbage or a path outside the workspace', async () => {
    const ws = await tempWorkspace();
    const file = path.join(ws.root, 'src/ReactionCard.tsx');
    const before = await readFile(file, 'utf8');
    const w = new Workspace(ws.root);
    try {
      await expect(applyPatch(w, 'src/ReactionCard.tsx', diff('      <img src={other} />', '      <img alt="" />'))).rejects.toMatchObject({ code: 'PATCH_NO_MATCH' });
      await expect(applyPatch(w, 'src/ReactionCard.tsx', diff('      <img src={src} />', '      <p dangerouslySetInnerHTML={{ __html: caption }} />'))).rejects.toMatchObject({ code: 'PATCH_REJECTED' });
      await expect(applyPatch(w, 'src/ReactionCard.tsx', 'not a diff at all')).rejects.toMatchObject({ code: 'PATCH_INVALID' });
      // A hunk header whose line counts lie: the diff parser throws, which must surface as PATCH_INVALID, not INTERNAL.
      const lying = diff('      <img src={src} />', '      <img src={src} alt="" />').replace(/@@ -(\d+),(\d+) \+(\d+),(\d+) @@/, (_m, a: string, b: string, c: string, d: string) => `@@ -${a},${b} +${c},${String(Number(d) + 1)} @@`);
      await expect(applyPatch(w, 'src/ReactionCard.tsx', lying)).rejects.toMatchObject({ code: 'PATCH_INVALID' });
      await expect(applyPatch(w, '../outside.tsx', diff('a', 'b'))).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
      expect(await readFile(file, 'utf8')).toBe(before);
    } finally {
      await ws.dispose();
    }
  });

  it('keeps CRLF line endings', async () => {
    const ws = await tempWorkspace(false);
    try {
      await put(ws.root, 'a.txt', 'one\r\ntwo\r\nthree\r\n');
      await applyPatch(new Workspace(ws.root), 'a.txt', ['--- a/a.txt', '+++ b/a.txt', '@@ -2,1 +2,1 @@', '-two', '+TWO', ''].join('\n'));
      expect(await readFile(path.join(ws.root, 'a.txt'), 'utf8')).toBe('one\r\nTWO\r\nthree\r\n');
    } finally {
      await ws.dispose();
    }
  });
});

describe('audit_wcag (real browser + axe-core, WCAG 2.2 AA)', () => {
  let site: Awaited<ReturnType<typeof serveStatic>>;
  let browser: Browser;
  beforeAll(async () => {
    site = await serveStatic(FIXTURE);
    browser = await chromium.launch({ channel: BROWSER_CHANNEL });
  });
  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  it('reports the missing alt text and the nameless button; the clean page passes', async () => {
    const bad = await auditWcag('/', { baseUrl: site.url, browser });
    expect(bad.violations.map((v) => v.id)).toEqual(expect.arrayContaining(['image-alt', 'button-name']));
    expect(bad.passed).toBe(false);
    const clean = await auditWcag('/clean.html', { baseUrl: site.url, browser });
    expect(clean.violations).toEqual([]);
  });

  it('refuses routes on another origin', () => {
    expect(() => routeUrl('http://127.0.0.1:5241', 'https://evil.example/')).toThrow(ToolFailure);
    expect(() => routeUrl('http://127.0.0.1:5241', '//evil.example/x')).toThrow(ToolFailure);
    expect(routeUrl('http://127.0.0.1:5241', '/feed')).toBe('http://127.0.0.1:5241/feed');
  });
});
