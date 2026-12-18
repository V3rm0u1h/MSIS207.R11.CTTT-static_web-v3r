/**
 * Audits a Playwright MCP `browser_snapshot` (ARIA snapshot YAML) for
 * live-DOM accessibility: the tree the browser actually exposes, not the
 * source code. Pure functions, so they are unit-tested without a browser.
 */
export interface AxNode {
  role: string;
  name: string | null;
  text: string | null;
  attrs: string[];
  ref: string | null;
  depth: number;
  line: number;
}

export type SnapshotRule =
  | 'interactive-without-name'
  | 'image-without-alt'
  | 'dialog-without-name'
  | 'missing-landmark'
  | 'multiple-main'
  | 'heading-h1-count'
  | 'heading-level-skip'
  | 'possible-clickable-generic';

export interface SnapshotFinding {
  rule: SnapshotRule;
  severity: 'error' | 'warning';
  wcag: string;
  line: number;
  node: string;
  message: string;
}

const INTERACTIVE = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'switch', 'tab', 'menuitem', 'slider', 'spinbutton', 'option']);
const ACTION_WORDS = /^(like|share|verify|delete|remove|post|submit|send|more|edit|follow|reply|close|open)$/i;

/** Pull the ```yaml block out of an MCP response (or accept raw YAML). */
export function extractSnapshotYaml(responseText: string): string {
  const m = /```yaml\r?\n([\s\S]*?)```/.exec(responseText);
  return (m?.[1] ?? responseText).replace(/\r/g, '');
}

const LINE = /^(\s*)- ([a-z]+)(?: "((?:[^"\\]|\\.)*)")?((?: \[[^\]]+\])*)(?::\s?(.*))?$/;

export function parseSnapshot(yaml: string): AxNode[] {
  const nodes: AxNode[] = [];
  yaml.split('\n').forEach((raw, i) => {
    const m = LINE.exec(raw);
    if (!m) return;
    const attrs = [...(m[4] ?? '').matchAll(/\[([^\]]+)\]/g)].map((a) => a[1] ?? '');
    const ref = attrs.find((a) => a.startsWith('ref='))?.slice(4) ?? null;
    const text = (m[5] ?? '').trim();
    nodes.push({
      role: m[2] ?? '',
      name: m[3] !== undefined ? m[3].replace(/\\"/g, '"') : null,
      text: text === '' ? null : text.replace(/^"|"$/g, ''),
      attrs: attrs.filter((a) => !a.startsWith('ref=')),
      ref,
      depth: (m[1] ?? '').length / 2,
      line: i + 1,
    });
  });
  return nodes;
}

const describe = (n: AxNode) => `${n.role}${n.name !== null ? ` "${n.name}"` : ''}${n.text ? `: ${n.text}` : ''}`;

export function auditSnapshot(yaml: string, options: { requireLandmarks?: string[] } = {}): SnapshotFinding[] {
  const nodes = parseSnapshot(yaml);
  const findings: SnapshotFinding[] = [];
  const add = (n: AxNode | null, rule: SnapshotRule, severity: SnapshotFinding['severity'], wcag: string, message: string) =>
    findings.push({ rule, severity, wcag, line: n?.line ?? 1, node: n ? describe(n) : '', message });

  for (const [i, n] of nodes.entries()) {
    const hasName = (n.name ?? '').trim() !== '';
    if (INTERACTIVE.has(n.role) && !hasName) {
      // A link's text child may be its name in older snapshots: accept inline text.
      if (!(n.role === 'link' && n.text)) add(n, 'interactive-without-name', 'error', '4.1.2 Name, Role, Value', `${n.role} has no accessible name`);
    }
    if (n.role === 'img' && !hasName) add(n, 'image-without-alt', 'error', '1.1.1 Non-text Content', 'image has no text alternative');
    if (n.role === 'dialog' && !hasName) add(n, 'dialog-without-name', 'error', '4.1.2 Name, Role, Value', 'dialog has no accessible name (aria-labelledby)');
    if (n.role === 'generic' && n.text && ACTION_WORDS.test(n.text)) {
      const child = nodes[i + 1];
      if (!(child && child.depth > n.depth && INTERACTIVE.has(child.role))) {
        add(n, 'possible-clickable-generic', 'warning', '2.1.1 Keyboard, 4.1.2', `"${n.text}" is exposed as plain generic text; if it is clickable it must be a <button>`);
      }
    }
  }

  for (const landmark of options.requireLandmarks ?? ['banner', 'main', 'navigation']) {
    if (!nodes.some((n) => n.role === landmark)) add(null, 'missing-landmark', 'error', '1.3.1 Info and Relationships', `no ${landmark} landmark`);
  }
  if (nodes.filter((n) => n.role === 'main').length > 1) add(null, 'multiple-main', 'error', '1.3.1 Info and Relationships', 'more than one main landmark');

  const headings = nodes.filter((n) => n.role === 'heading').map((n) => ({ n, level: Number(/level=(\d)/.exec(n.attrs.join(' '))?.[1] ?? 0) }));
  const h1 = headings.filter((h) => h.level === 1).length;
  if (h1 !== 1) add(null, 'heading-h1-count', 'error', '1.3.1 / 2.4.6', `expected exactly one h1, found ${h1}`);
  let prev = 0;
  for (const h of headings) {
    if (prev && h.level > prev + 1) add(h.n, 'heading-level-skip', 'warning', '1.3.1 / 2.4.6', `heading jumps from h${prev} to h${h.level}`);
    prev = h.level;
  }
  return findings.sort((a, b) => a.line - b.line);
}

/** Find the ref of the first node matching role + name (exact or RegExp). */
export function findRef(yaml: string, role: string, name: string | RegExp): string {
  const node = parseSnapshot(yaml).find((n) => n.role === role && n.name !== null && (typeof name === 'string' ? n.name === name : name.test(n.name)));
  if (!node?.ref) throw new TypeError(`No ${role} named ${String(name)} in the snapshot`);
  return node.ref;
}

export function summarizeRoles(yaml: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const n of parseSnapshot(yaml)) if (INTERACTIVE.has(n.role) || ['banner', 'main', 'navigation', 'dialog', 'heading', 'article', 'region', 'form'].includes(n.role)) counts[n.role] = (counts[n.role] ?? 0) + 1;
  return counts;
}

/** ex0 shows a "Checking session…" status until Firebase auth resolves; only then do Sign in / Sign out exist. */
export function authSettled(yaml: string): boolean {
  if (/Checking session/.test(yaml)) return false;
  return parseSnapshot(yaml).some((n) => n.role === 'button' && (n.name === 'Sign in' || n.name === 'Sign out'));
}
