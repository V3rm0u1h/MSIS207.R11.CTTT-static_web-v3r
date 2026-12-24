import AxeBuilder from '@axe-core/playwright';
import { chromium, type Browser } from 'playwright';
import { ToolFailure } from '../server/workspace.js';

export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

export interface TreeNode {
  role: string;
  name: string | null;
  attrs: Record<string, string>;
  depth: number;
  line: number;
}

export interface WcagFinding {
  source: 'aria-tree' | 'axe';
  rule: string;
  wcag: string;
  impact: 'critical' | 'serious' | 'moderate' | 'minor';
  target: string;
  message: string;
}

export interface WcagRouteReport {
  route: string;
  url: string;
  title: string;
  status: number | null;
  nodeCount: number;
  /** The accessibility tree (Playwright aria snapshot, YAML), truncated for the model. */
  tree: string;
  findings: WcagFinding[];
  passed: boolean;
}

const MAX_TREE_CHARS = 6000;

/**
 * Parses Playwright's aria snapshot (YAML-like) into flat nodes.
 *   - button "Like"            → role button, name "Like"
 *   - heading "Feed" [level=2] → attrs.level = "2"
 *   - button                   → no accessible name
 */
export function parseAriaSnapshot(yaml: string): TreeNode[] {
  const nodes: TreeNode[] = [];
  yaml.split(/\r?\n/).forEach((raw, i) => {
    const m = /^(\s*)- ([a-z]+)(?: "((?:[^"\\]|\\.)*)")?((?: \[[^\]]+\])*)\s*:?/.exec(raw);
    if (!m) return;
    const attrs: Record<string, string> = {};
    for (const a of (m[4] ?? '').matchAll(/\[([a-z-]+)(?:=([^\]]+))?\]/g)) attrs[a[1] ?? ''] = a[2] ?? 'true';
    nodes.push({ role: m[2] ?? '', name: m[3] === undefined ? null : m[3].replace(/\\"/g, '"'), attrs, depth: (m[1] ?? '').length / 2, line: i + 1 });
  });
  return nodes;
}

const NAMED_ROLES = new Set(['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'slider', 'switch', 'spinbutton', 'searchbox', 'menuitem', 'tab', 'img']);

/** Accessibility-tree rules (WCAG 2.2 AA) evaluated on the parsed tree itself. */
export function auditTree(nodes: readonly TreeNode[]): WcagFinding[] {
  const out: WcagFinding[] = [];
  const where = (n: TreeNode) => `${n.role}${n.name ? ` "${n.name}"` : ''} (tree line ${n.line})`;
  for (const n of nodes) {
    if (NAMED_ROLES.has(n.role) && (n.name === null || n.name.trim() === '')) {
      const isImg = n.role === 'img';
      out.push({
        source: 'aria-tree',
        rule: isImg ? 'image-without-name' : 'control-without-name',
        wcag: isImg ? '1.1.1 Non-text Content' : '4.1.2 Name, Role, Value',
        impact: 'critical',
        target: where(n),
        message: isImg ? 'Image has no text alternative' : `A ${n.role} has no accessible name; screen readers announce only its role`,
      });
    }
  }
  if (!nodes.some((n) => n.role === 'main')) {
    out.push({ source: 'aria-tree', rule: 'no-main-landmark', wcag: '1.3.1 Info and Relationships', impact: 'moderate', target: 'page', message: 'The page has no main landmark' });
  }
  const headings = nodes.filter((n) => n.role === 'heading' && n.attrs.level !== undefined);
  if (!headings.some((h) => h.attrs.level === '1')) {
    out.push({ source: 'aria-tree', rule: 'no-h1', wcag: '1.3.1 Info and Relationships', impact: 'moderate', target: 'page', message: 'The page has no level-1 heading' });
  }
  let previous = 0;
  for (const h of headings) {
    const level = Number(h.attrs.level);
    if (previous > 0 && level > previous + 1) {
      out.push({ source: 'aria-tree', rule: 'heading-level-skip', wcag: '1.3.1 Info and Relationships', impact: 'moderate', target: where(h), message: `Heading jumps from level ${previous} to ${level}` });
    }
    previous = level;
  }
  return out;
}

const SAFE_ROUTE = /^\/[A-Za-z0-9\-._~/%?=&#]*$/;

/** Joins a route to the configured loopback base; the route can never change the host. */
export function routeUrl(baseUrl: string, route: string): string {
  if (!SAFE_ROUTE.test(route) || route.startsWith('//') || route.includes('\\')) {
    throw new ToolFailure('BAD_ROUTE', `Route must be a path such as "/" or "/feed", got "${route}"`);
  }
  const base = new URL(baseUrl);
  const url = new URL(route, base);
  if (url.origin !== base.origin) throw new ToolFailure('BAD_ROUTE', 'Route must stay on the configured audit origin');
  return url.toString();
}

export interface AuditOptions {
  baseUrl: string;
  channel: 'msedge' | 'chrome' | 'chromium';
  /** Lets tests reuse one browser; by default each call launches and closes its own. */
  browser?: Browser;
}

/** Opens the route in a real browser, inspects the accessibility tree, runs axe (WCAG 2.2 AA). */
export async function auditWcagRoute(route: string, { baseUrl, channel, browser: shared }: AuditOptions): Promise<WcagRouteReport> {
  const url = routeUrl(baseUrl, route);
  const browser = shared ?? (await chromium.launch(channel === 'chromium' ? { headless: true } : { channel, headless: true }));
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const page = await context.newPage();
    let response;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: 15_000 });
    } catch (error) {
      throw new ToolFailure('NAVIGATION_FAILED', `Could not load ${url}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
    }
    const tree = await page.locator('body').ariaSnapshot();
    const nodes = parseAriaSnapshot(tree);
    const axe = await new AxeBuilder({ page }).withTags([...WCAG_TAGS]).analyze();
    const axeFindings: WcagFinding[] = axe.violations.flatMap((v) =>
      v.nodes.map((node) => ({
        source: 'axe' as const,
        rule: v.id,
        wcag: v.tags.filter((t) => /^wcag\d/.test(t)).join(', '),
        impact: (node.impact ?? v.impact ?? 'moderate') as WcagFinding['impact'],
        target: node.target.join(' '),
        message: v.help,
      })),
    );
    const findings = [...auditTree(nodes), ...axeFindings];
    return {
      route,
      url,
      title: await page.title(),
      status: response?.status() ?? null,
      nodeCount: nodes.length,
      tree: tree.length > MAX_TREE_CHARS ? `${tree.slice(0, MAX_TREE_CHARS)}\n# … truncated` : tree,
      findings,
      passed: findings.length === 0,
    };
  } finally {
    await context.close();
    if (!shared) await browser.close();
  }
}
