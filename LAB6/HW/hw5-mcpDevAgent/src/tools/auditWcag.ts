import AxeBuilder from '@axe-core/playwright';
import type { McpServer } from '@modelcontextprotocol/server';
import { chromium, type Browser } from 'playwright';
import * as z from 'zod/v4';
import { ToolFailure } from '../server/workspace.js';
import { guard, ok, type ToolContext } from './context.js';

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
  url: string;
  title: string;
  status: number | null;
  nodeCount: number;
  /** The accessibility tree (Playwright aria snapshot, YAML), truncated for the model. */
  tree: string;
  violationCount: number;
  violations: WcagFinding[];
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

const BUTTON_ROLES = new Set(['button', 'menuitem', 'tab', 'switch']);
/** Form fields: an unnamed one is a missing <label> (1.3.1, 3.3.2, 4.1.2). */
const FIELD_ROLES = new Set(['textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'slider', 'spinbutton', 'listbox']);

const unnamed = (n: TreeNode) => n.name === null || n.name.trim() === '';

/**
 * HW5 contract rules on the live accessibility tree:
 * unlabeled buttons, missing labels, broken headings (plus unnamed images/links and the main landmark).
 */
export function auditTree(nodes: readonly TreeNode[]): WcagFinding[] {
  const out: WcagFinding[] = [];
  const where = (n: TreeNode) => `${n.role}${n.name ? ` "${n.name}"` : ''} (tree line ${n.line})`;
  const add = (rule: string, wcag: string, impact: WcagFinding['impact'], target: string, message: string) =>
    out.push({ source: 'aria-tree', rule, wcag, impact, target, message });

  for (const n of nodes) {
    if (!unnamed(n)) continue;
    if (BUTTON_ROLES.has(n.role)) add('unlabeled-button', '4.1.2 Name, Role, Value', 'critical', where(n), `A ${n.role} has no accessible name; screen readers announce only "${n.role}"`);
    else if (FIELD_ROLES.has(n.role)) add('missing-label', '1.3.1 Info and Relationships; 3.3.2 Labels or Instructions', 'critical', where(n), `A ${n.role} has no label (no <label for>, aria-label or aria-labelledby)`);
    else if (n.role === 'img') add('image-without-alt', '1.1.1 Non-text Content', 'critical', where(n), 'Image has no text alternative');
    else if (n.role === 'link') add('link-without-name', '2.4.4 Link Purpose; 4.1.2', 'serious', where(n), 'Link has no accessible name');
  }
  if (!nodes.some((n) => n.role === 'main')) add('no-main-landmark', '1.3.1 Info and Relationships', 'moderate', 'page', 'The page has no main landmark');

  const headings = nodes.filter((n) => n.role === 'heading' && n.attrs.level !== undefined);
  const h1s = headings.filter((h) => h.attrs.level === '1');
  if (h1s.length === 0) add('broken-heading:no-h1', '1.3.1 Info and Relationships; 2.4.6 Headings and Labels', 'moderate', 'page', 'The page has no level-1 heading');
  for (const extra of h1s.slice(1)) add('broken-heading:multiple-h1', '1.3.1; 2.4.6', 'moderate', where(extra), 'More than one level-1 heading');
  let previous = 0;
  for (const h of headings) {
    const level = Number(h.attrs.level);
    if (unnamed(h)) add('broken-heading:empty', '2.4.6 Headings and Labels', 'serious', where(h), 'Heading has no text');
    if (previous > 0 && level > previous + 1) add('broken-heading:level-skip', '1.3.1 Info and Relationships', 'moderate', where(h), `Heading jumps from level ${previous} to ${level}`);
    previous = level;
  }
  return out;
}

/**
 * The contract takes a full URL (`z.string().url()`), which on its own would let
 * a prompt-injected agent open any host (SSRF, file://, intranet). The URL must
 * sit on the configured loopback audit origin.
 */
export function checkAuditUrl(baseUrl: string, url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ToolFailure('BAD_URL', `Not a URL: "${url}"`);
  }
  const base = new URL(baseUrl);
  if (parsed.origin !== base.origin || parsed.username !== '' || parsed.password !== '') {
    throw new ToolFailure('BAD_URL', `URL must be on the configured audit origin ${base.origin}, got ${parsed.origin}`);
  }
  return parsed.toString();
}

export interface AuditOptions {
  baseUrl: string;
  channel: 'msedge' | 'chrome' | 'chromium';
  /** Lets tests reuse one browser; by default each call launches and closes its own. */
  browser?: Browser;
}

/** Opens the route in a real browser, inspects the accessibility tree, runs axe (WCAG 2.2 AA). */
export async function auditWcagRoute(target: string, { baseUrl, channel, browser: shared }: AuditOptions): Promise<WcagRouteReport> {
  const url = checkAuditUrl(baseUrl, target);
  const browser = shared ?? (await chromium.launch(channel === 'chromium' ? { headless: true } : { channel, headless: true }));
  try {
    return await auditInBrowser(browser, url);
  } finally {
    // The contract's sample closes the browser only on success; a failed goto would leak a Chromium process.
    if (!shared) await browser.close();
  }
}

async function auditInBrowser(browser: Browser, url: string): Promise<WcagRouteReport> {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const page = await context.newPage();
    let response;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: 15_000 });
    } catch (error) {
      throw new ToolFailure('NAVIGATION_FAILED', `Could not load ${url}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
    }
    // page.accessibility.snapshot() (the contract sample) no longer exists in Playwright 1.66;
    // the ARIA snapshot is the supported accessibility-tree API.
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
    const violations = [...auditTree(nodes), ...axeFindings];
    return {
      url,
      title: await page.title(),
      status: response?.status() ?? null,
      nodeCount: nodes.length,
      tree: tree.length > MAX_TREE_CHARS ? `${tree.slice(0, MAX_TREE_CHARS)}\n# … truncated` : tree,
      violationCount: violations.length,
      violations,
    };
  } finally {
    await context.close();
  }
}

export const AuditInput = z.object({ url: z.url({ protocol: /^https?$/ }).describe('Full URL of the locally served page, e.g. "http://127.0.0.1:5231/"') }).strict();
export const WcagViolation = z.object({
  source: z.enum(['aria-tree', 'axe']),
  rule: z.string(),
  wcag: z.string(),
  impact: z.enum(['critical', 'serious', 'moderate', 'minor']),
  target: z.string(),
  message: z.string(),
});
export const AuditOutput = z.object({
  url: z.string(),
  title: z.string(),
  status: z.number().int().nullable(),
  nodeCount: z.number().int().nonnegative(),
  tree: z.string(),
  violationCount: z.number().int().nonnegative(),
  violations: z.array(WcagViolation),
});

/** Tool 2 of the HW5 contract: read-only, autonomous execution permitted. */
export function registerWcagTool(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'audit_wcag_route',
    {
      title: 'Audit a page for WCAG 2.2 AA',
      description:
        'READ-ONLY. Inspects the DOM accessibility tree snapshot of a locally served page in headless Playwright for unlabeled buttons, missing labels and broken headings, and runs axe-core (WCAG 2.2 AA). Only URLs on the configured loopback origin are allowed.',
      inputSchema: AuditInput,
      outputSchema: AuditOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ url }) =>
      guard(ctx.log, 'audit_wcag_route', async () => {
        const report = await auditWcagRoute(url, { baseUrl: ctx.auditBaseUrl, channel: ctx.browserChannel, ...(ctx.browser ? { browser: ctx.browser } : {}) });
        return ok({ ...report }, `${report.url}: violationCount ${report.violationCount}, ${report.nodeCount} tree nodes`);
      }),
  );
}
