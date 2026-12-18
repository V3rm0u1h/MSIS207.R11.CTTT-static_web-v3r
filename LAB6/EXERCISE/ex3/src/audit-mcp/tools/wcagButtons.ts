import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseJs } from '@babel/parser';
import type * as t from '@babel/types';
import { parse as parseHtml, type DefaultTreeAdapterMap } from 'parse5';
import { toPosix, walkFiles } from '../fsWalk.js';

export type WcagRule =
  | 'clickable-non-interactive'
  | 'button-missing-accessible-name'
  | 'role-button-not-focusable'
  | 'anchor-without-href-as-button'
  | 'parse-error';

export const WCAG_REFS: Record<WcagRule, string> = {
  'clickable-non-interactive': '2.1.1 Keyboard, 4.1.2 Name, Role, Value',
  'button-missing-accessible-name': '4.1.2 Name, Role, Value; 2.5.3 Label in Name',
  'role-button-not-focusable': '2.1.1 Keyboard',
  'anchor-without-href-as-button': '2.1.1 Keyboard, 4.1.2 Name, Role, Value',
  'parse-error': 'n/a (file could not be audited)',
};

export interface WcagFinding {
  rule: WcagRule;
  wcag: string;
  file: string;
  line: number;
  column: number;
  element: string;
  message: string;
}

export interface WcagReport {
  filesScanned: number;
  buttonsFound: number;
  findings: WcagFinding[];
  passed: boolean;
}

const NON_INTERACTIVE = new Set(['div', 'span', 'li', 'p', 'img', 'section', 'article', 'td', 'tr', 'label', 'svg', 'i']);
const FILES = /\.(?:jsx|tsx|html?)$/i;

// ---------------------------------------------------------------- JSX

type Attr = { name: string; value: string | true | null };

function jsxAttrs(el: t.JSXOpeningElement): { attrs: Attr[]; spread: boolean } {
  const attrs: Attr[] = [];
  let spread = false;
  for (const a of el.attributes) {
    if (a.type === 'JSXSpreadAttribute') {
      spread = true;
      continue;
    }
    const name = a.name.type === 'JSXIdentifier' ? a.name.name : `${a.name.namespace.name}:${a.name.name.name}`;
    let value: Attr['value'] = true;
    if (a.value?.type === 'StringLiteral') value = a.value.value;
    else if (a.value?.type === 'JSXExpressionContainer') {
      const e = a.value.expression;
      value = e.type === 'StringLiteral' ? e.value : e.type === 'NumericLiteral' ? String(e.value) : null; // null = dynamic
    }
    attrs.push({ name, value });
  }
  return { attrs, spread };
}

const attr = (attrs: Attr[], name: string) => attrs.find((a) => a.name.toLowerCase() === name.toLowerCase());
const hasNonEmpty = (a: Attr | undefined) => a !== undefined && (a.value === null || (typeof a.value === 'string' && a.value.trim() !== ''));

/** Does this JSX subtree give a button an accessible name? Dynamic expressions count as a name (cannot be proven empty). */
function jsxHasName(children: t.JSXElement['children']): boolean {
  for (const c of children) {
    if (c.type === 'JSXText' && c.value.trim() !== '') return true;
    if (c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression') {
      const e = c.expression;
      if (e.type === 'StringLiteral') {
        if (e.value.trim() !== '') return true;
      } else return true;
    }
    if (c.type === 'JSXElement') {
      const name = c.openingElement.name.type === 'JSXIdentifier' ? c.openingElement.name.name : '';
      const { attrs } = jsxAttrs(c.openingElement);
      if (attr(attrs, 'aria-hidden')?.value === 'true') continue;
      if (name === 'img' && hasNonEmpty(attr(attrs, 'alt'))) return true;
      if (name === 'title' && jsxHasName(c.children)) return true;
      if (/^[A-Z]/.test(name)) return true; // custom component: may render text, cannot prove otherwise
      if (hasNonEmpty(attr(attrs, 'aria-label'))) return true;
      if (jsxHasName(c.children)) return true;
    }
    if (c.type === 'JSXFragment' && jsxHasName(c.children)) return true;
  }
  return false;
}

function auditJsx(file: string, source: string, out: WcagFinding[]): number {
  const ast = parseJs(source, { sourceType: 'module', plugins: ['jsx', 'typescript'], errorRecovery: false });
  let buttons = 0;
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    const n = node as t.Node;
    if (n.type === 'JSXElement') {
      const open = n.openingElement;
      const tag = open.name.type === 'JSXIdentifier' ? open.name.name : '';
      const { attrs, spread } = jsxAttrs(open);
      const loc = open.loc?.start ?? { line: 1, column: 0 };
      const push = (rule: WcagRule, message: string) =>
        out.push({ rule, wcag: WCAG_REFS[rule], file, line: loc.line, column: loc.column + 1, element: `<${tag}>`, message });
      const onClick = attr(attrs, 'onClick');
      const role = attr(attrs, 'role')?.value;
      if (tag === 'button' || role === 'button') buttons += 1;
      if (tag === 'button' && !spread) {
        const named = ['aria-label', 'aria-labelledby', 'title'].some((k) => hasNonEmpty(attr(attrs, k)));
        if (!named && !jsxHasName(n.children)) push('button-missing-accessible-name', 'Button has no text, aria-label, aria-labelledby or title; screen readers announce only "button".');
      }
      if (onClick && NON_INTERACTIVE.has(tag)) {
        push('clickable-non-interactive', `<${tag} onClick> is not focusable and has no role. Use <button type="button"> (Project rule 1).`);
      } else if (role === 'button' && tag !== 'button' && attr(attrs, 'tabIndex') === undefined) {
        push('role-button-not-focusable', `role="button" on <${tag}> without tabIndex cannot be reached by keyboard.`);
      }
      if (tag === 'a' && onClick && attr(attrs, 'href') === undefined) {
        push('anchor-without-href-as-button', '<a onClick> without href is not focusable; use <button> for actions.');
      }
    }
    for (const [key, value] of Object.entries(n)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra' || key === 'leadingComments' || key === 'trailingComments') continue;
      if (typeof value === 'object' && value !== null) visit(value);
    }
  };
  visit(ast.program);
  return buttons;
}

// ---------------------------------------------------------------- HTML

type HtmlNode = DefaultTreeAdapterMap['node'];
type HtmlElement = DefaultTreeAdapterMap['element'];
const isElement = (n: HtmlNode): n is HtmlElement => 'tagName' in n;
const hAttr = (el: HtmlElement, name: string) => el.attrs.find((a) => a.name === name)?.value;

function htmlHasName(el: HtmlElement): boolean {
  for (const c of el.childNodes) {
    if (c.nodeName === '#text' && 'value' in c && c.value.trim() !== '') return true;
    if (isElement(c)) {
      if (hAttr(c, 'aria-hidden') === 'true') continue;
      if (c.tagName === 'img' && (hAttr(c, 'alt') ?? '').trim() !== '') return true;
      if ((hAttr(c, 'aria-label') ?? '').trim() !== '') return true;
      if (htmlHasName(c)) return true;
    }
  }
  return false;
}

function auditHtml(file: string, source: string, out: WcagFinding[]): number {
  const doc = parseHtml(source, { sourceCodeLocationInfo: true });
  let buttons = 0;
  const visit = (node: HtmlNode) => {
    if (isElement(node)) {
      const tag = node.tagName;
      const loc = node.sourceCodeLocation ?? { startLine: 1, startCol: 1 };
      const push = (rule: WcagRule, message: string) =>
        out.push({ rule, wcag: WCAG_REFS[rule], file, line: loc.startLine, column: loc.startCol, element: `<${tag}>`, message });
      const role = hAttr(node, 'role');
      if (tag === 'button' || role === 'button') buttons += 1;
      if (tag === 'button') {
        const named = ['aria-label', 'aria-labelledby', 'title'].some((k) => (hAttr(node, k) ?? '').trim() !== '');
        if (!named && !htmlHasName(node)) push('button-missing-accessible-name', 'Button has no text, aria-label, aria-labelledby or title.');
      }
      // type=submit/reset get a browser default name ("Submit"/"Reset"); only type=button has none.
      if (tag === 'input' && hAttr(node, 'type') === 'button' && (hAttr(node, 'value') ?? '').trim() === '' && !(hAttr(node, 'aria-label') ?? '').trim()) {
        push('button-missing-accessible-name', '<input type="button"> has no value or aria-label.');
      }
      const onclick = hAttr(node, 'onclick') !== undefined;
      if (onclick && NON_INTERACTIVE.has(tag)) push('clickable-non-interactive', `<${tag} onclick> is not focusable and has no role. Use <button type="button">.`);
      else if (role === 'button' && tag !== 'button' && hAttr(node, 'tabindex') === undefined) push('role-button-not-focusable', `role="button" on <${tag}> without tabindex.`);
      if (tag === 'a' && onclick && hAttr(node, 'href') === undefined) push('anchor-without-href-as-button', '<a onclick> without href is not focusable.');
    }
    if ('childNodes' in node) for (const c of node.childNodes) visit(c);
    if (isElement(node) && node.tagName === 'template' && 'content' in node) visit(node.content);
  };
  visit(doc);
  return buttons;
}

export async function auditWcagButtons(root: string, target: string): Promise<WcagReport> {
  const files = await walkFiles(target, (f) => FILES.test(f) && !/\.(test|spec|stories)\.[jt]sx$/.test(f));
  const findings: WcagFinding[] = [];
  let buttonsFound = 0;
  for (const full of files) {
    const file = toPosix(path.relative(root, full));
    const source = await readFile(full, 'utf8');
    try {
      buttonsFound += /\.html?$/i.test(full) ? auditHtml(file, source, findings) : auditJsx(file, source, findings);
    } catch (error) {
      findings.push({ rule: 'parse-error', wcag: WCAG_REFS['parse-error'], file, line: 1, column: 1, element: '', message: `Could not parse: ${(error as Error).message.slice(0, 160)}` });
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
  return { filesScanned: files.length, buttonsFound, findings, passed: findings.length === 0 };
}
