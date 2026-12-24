import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WORKSPACE } from '../config.js';
import { serveStatic } from '../test/staticSite.js';
import { auditTree, auditWcagRoute, checkAuditUrl, parseAriaSnapshot } from './auditWcag.js';

describe('accessibility-tree parsing and rules', () => {
  const yaml = ['- banner:', '  - heading "Feed" [level=1]', '- main:', '  - heading "Posts" [level=3]', '  - button', '  - img', '  - link "Clean"', '  - button "Say \\"hi\\""', '  - textbox', '  - checkbox "Remember me"'].join('\n');

  it('parses roles, names, attributes and depth', () => {
    const nodes = parseAriaSnapshot(yaml);
    expect(nodes.map((n) => [n.role, n.name, n.depth])).toEqual([
      ['banner', null, 0], ['heading', 'Feed', 1], ['main', null, 0], ['heading', 'Posts', 1], ['button', null, 1], ['img', null, 1], ['link', 'Clean', 1], ['button', 'Say "hi"', 1], ['textbox', null, 1], ['checkbox', 'Remember me', 1],
    ]);
    expect(nodes[3]?.attrs).toEqual({ level: '3' });
  });

  it('flags the contract trio: unlabeled button, missing label, broken heading (plus the unnamed image)', () => {
    expect(auditTree(parseAriaSnapshot(yaml)).map((f) => f.rule)).toEqual(['unlabeled-button', 'image-without-alt', 'missing-label', 'broken-heading:level-skip']);
  });

  it('flags a page without main landmark or h1', () => {
    expect(auditTree(parseAriaSnapshot('- heading "x" [level=2]')).map((f) => f.rule)).toEqual(['no-main-landmark', 'broken-heading:no-h1']);
  });

  it('flags several h1s, empty headings and unnamed menu items / switches', () => {
    const rules = auditTree(parseAriaSnapshot(['- main:', '  - heading "A" [level=1]', '  - heading [level=1]', '  - menuitem', '  - switch', '  - link'].join('\n'))).map((f) => f.rule);
    expect(rules).toEqual(['unlabeled-button', 'unlabeled-button', 'link-without-name', 'broken-heading:multiple-h1', 'broken-heading:empty']);
  });

  it('a named tree has no violations', () => {
    expect(auditTree(parseAriaSnapshot(['- main:', '  - heading "A" [level=1]', '  - heading "B" [level=2]', '  - textbox "Email"', '  - button "Send"'].join('\n')))).toEqual([]);
  });
});

describe('checkAuditUrl: a full URL is accepted only on the configured loopback origin', () => {
  const base = 'http://127.0.0.1:5231';
  it.each([`${base}/`, `${base}/feed.html`, `${base}/a/b?x=1#c`])('accepts %s', (u) => expect(checkAuditUrl(base, u).startsWith(`${base}/`)).toBe(true));
  it.each([
    'http://evil.example/',
    'http://127.0.0.1:22/',
    'https://127.0.0.1:5231/',
    'http://localhost:5231/',
    'http://user:pw@127.0.0.1:5231/',
    'http://169.254.169.254/latest/meta-data/',
    'file:///C:/Windows/win.ini',
    'javascript:alert(1)',
  ])('refuses %s', (u) => {
    expect(() => checkAuditUrl(base, u)).toThrow(/audit origin/);
  });
  it('refuses a non-URL', () => expect(() => checkAuditUrl(base, '/feed')).toThrow(/Not a URL/));
});

describe('audit_wcag_route in Microsoft Edge against the fixture site', () => {
  let site: Awaited<ReturnType<typeof serveStatic>>;
  let browser: Browser;
  beforeAll(async () => {
    site = await serveStatic(DEFAULT_WORKSPACE);
    browser = await chromium.launch({ channel: 'msedge', headless: true });
  });
  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  it('finds the planted defects through the accessibility tree and axe', async () => {
    const report = await auditWcagRoute(`${site.baseUrl}/`, { baseUrl: site.baseUrl, channel: 'msedge', browser });
    expect(report.status).toBe(200);
    expect(report.tree).toContain('- main:');
    const tree = report.violations.filter((f) => f.source === 'aria-tree').map((f) => f.rule);
    expect(tree).toEqual(expect.arrayContaining(['unlabeled-button', 'missing-label', 'broken-heading:level-skip', 'image-without-alt', 'link-without-name']));
    const axe = report.violations.filter((f) => f.source === 'axe').map((f) => f.rule);
    expect(axe).toEqual(expect.arrayContaining(['button-name', 'image-alt', 'link-name', 'label']));
    expect(report.violationCount).toBe(report.violations.length);
    expect(report.violationCount).toBeGreaterThan(0);
  });

  it('passes the accessible page', async () => {
    const report = await auditWcagRoute(`${site.baseUrl}/clean.html`, { baseUrl: site.baseUrl, channel: 'msedge', browser });
    expect(report.violations).toEqual([]);
    expect(report.violationCount).toBe(0);
  });

  it('closes its own browser even when navigation fails (no leaked Chromium)', async () => {
    const launched: Browser[] = [];
    const realLaunch = chromium.launch.bind(chromium);
    const spy = vi.spyOn(chromium, 'launch').mockImplementation(async (opts) => {
      const b = await realLaunch(opts);
      launched.push(b);
      return b;
    });
    try {
      await expect(auditWcagRoute(`${site.baseUrl}/missing.html`, { baseUrl: site.baseUrl, channel: 'msedge' })).resolves.toMatchObject({ status: 404 });
      const dead = 'http://127.0.0.1:9/';
      await expect(auditWcagRoute(dead, { baseUrl: dead, channel: 'msedge' })).rejects.toThrow(/NAVIGATION_FAILED|Could not load/);
    } finally {
      spy.mockRestore();
    }
    expect(launched).toHaveLength(2);
    expect(launched.map((b) => b.isConnected())).toEqual([false, false]);
  });
});
