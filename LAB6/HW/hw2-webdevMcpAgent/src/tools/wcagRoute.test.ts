import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_WORKSPACE } from '../config.js';
import { serveStatic } from '../test/staticSite.js';
import { auditTree, auditWcagRoute, parseAriaSnapshot, routeUrl } from './wcagRoute.js';

describe('accessibility-tree parsing and rules', () => {
  const yaml = ['- banner:', '  - heading "Feed" [level=1]', '- main:', '  - heading "Posts" [level=3]', '  - button', '  - img', '  - link "Clean"', '  - button "Say \\"hi\\""'].join('\n');

  it('parses roles, names, attributes and depth', () => {
    const nodes = parseAriaSnapshot(yaml);
    expect(nodes.map((n) => [n.role, n.name, n.depth])).toEqual([
      ['banner', null, 0], ['heading', 'Feed', 1], ['main', null, 0], ['heading', 'Posts', 1], ['button', null, 1], ['img', null, 1], ['link', 'Clean', 1], ['button', 'Say "hi"', 1],
    ]);
    expect(nodes[3]?.attrs).toEqual({ level: '3' });
  });

  it('flags unnamed controls and images and heading skips; a landmark and h1 are present', () => {
    expect(auditTree(parseAriaSnapshot(yaml)).map((f) => f.rule)).toEqual(['control-without-name', 'image-without-name', 'heading-level-skip']);
  });

  it('flags a page without main landmark or h1', () => {
    expect(auditTree(parseAriaSnapshot('- heading "x" [level=2]')).map((f) => f.rule)).toEqual(['no-main-landmark', 'no-h1']);
  });
});

describe('routeUrl: the route can never leave the loopback origin', () => {
  const base = 'http://127.0.0.1:5231';
  it.each(['/', '/feed.html', '/a/b?x=1#c'])('accepts %s', (r) => expect(routeUrl(base, r).startsWith(`${base}/`)).toBe(true));
  it.each(['//evil.example/', 'http://evil.example/', 'https:evil', 'feed', '/\\evil', 'javascript:alert(1)'])('refuses %s', (r) => {
    expect(() => routeUrl(base, r)).toThrow(/Route must/);
  });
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
    const report = await auditWcagRoute('/', { baseUrl: site.baseUrl, channel: 'msedge', browser });
    expect(report.status).toBe(200);
    expect(report.tree).toContain('- main:');
    const tree = report.findings.filter((f) => f.source === 'aria-tree').map((f) => f.rule);
    expect(tree).toEqual(expect.arrayContaining(['control-without-name', 'heading-level-skip']));
    const axe = report.findings.filter((f) => f.source === 'axe').map((f) => f.rule);
    expect(axe).toEqual(expect.arrayContaining(['button-name', 'image-alt', 'link-name']));
    expect(report.passed).toBe(false);
  });

  it('passes the accessible page', async () => {
    const report = await auditWcagRoute('/clean.html', { baseUrl: site.baseUrl, channel: 'msedge', browser });
    expect(report.findings).toEqual([]);
    expect(report.passed).toBe(true);
  });
});
