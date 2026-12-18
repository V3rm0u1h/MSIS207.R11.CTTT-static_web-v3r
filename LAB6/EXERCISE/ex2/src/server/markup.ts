/**
 * Pure source analysers used by the tools. They work on raw HTML/JSX text
 * and never evaluate it, so a hostile file is only ever read as a string.
 */

const SEMANTIC_TAGS = new Set([
  'main', 'header', 'footer', 'nav', 'section', 'article', 'aside', 'figure', 'figcaption',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'button', 'form', 'label',
  'fieldset', 'legend', 'dialog', 'time', 'output', 'table', 'details', 'summary',
]);

export interface ComponentInspection {
  bytes: number;
  lineCount: number;
  tagCounts: Record<string, number>;
  divCount: number;
  semanticCount: number;
  divRatio: number;
}

export type FindingRule = 'clickable-div' | 'unsafe-html-sink' | 'div-soup';

export interface MarkupFinding {
  rule: FindingRule;
  line: number;
  message: string;
  snippet: string;
}

const OPEN_TAG = /<([a-z][a-z0-9-]*)\b/g;

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function snippetAt(text: string, index: number): string {
  const end = text.indexOf('\n', index);
  return text.slice(index, end === -1 ? undefined : end).trim().slice(0, 120);
}

export function inspectMarkup(text: string): ComponentInspection {
  const tagCounts: Record<string, number> = {};
  for (const match of text.matchAll(OPEN_TAG)) {
    const tag = match[1] ?? '';
    tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
  }
  const divCount = tagCounts.div ?? 0;
  const semanticCount = Object.entries(tagCounts)
    .filter(([tag]) => SEMANTIC_TAGS.has(tag))
    .reduce((sum, [, n]) => sum + n, 0);
  const total = divCount + semanticCount;
  return {
    bytes: Buffer.byteLength(text, 'utf8'),
    lineCount: text === '' ? 0 : text.split('\n').length,
    tagCounts,
    divCount,
    semanticCount,
    divRatio: total === 0 ? 0 : Number((divCount / total).toFixed(3)),
  };
}

const CLICKABLE_DIV = /<div\b[^>]*\bon(?:click|Click)\s*=/g;
const UNSAFE_SINKS = /\b(innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write)\b/g;

export function lintMarkup(text: string): MarkupFinding[] {
  const findings: MarkupFinding[] = [];
  for (const m of text.matchAll(CLICKABLE_DIV)) {
    findings.push({
      rule: 'clickable-div',
      line: lineOf(text, m.index),
      message: 'Clickable <div> is not keyboard-focusable and has no role; use <button type="button">.',
      snippet: snippetAt(text, m.index),
    });
  }
  for (const m of text.matchAll(UNSAFE_SINKS)) {
    findings.push({
      rule: 'unsafe-html-sink',
      line: lineOf(text, m.index),
      message: `${m[1]} parses strings as HTML (XSS); render text with textContent or JSX text nodes.`,
      snippet: snippetAt(text, m.index),
    });
  }
  const inspection = inspectMarkup(text);
  if (inspection.divCount >= 4 && inspection.divRatio > 0.5) {
    findings.push({
      rule: 'div-soup',
      line: 1,
      message: `${inspection.divCount} <div> vs ${inspection.semanticCount} semantic elements (ratio ${inspection.divRatio}).`,
      snippet: '',
    });
  }
  return findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}
