import type { SelfHealReport } from './selfHeal.js';

/** Fence untrusted tool text so it can never break out of its code block in Markdown. */
function fence(text: string): string {
  return ['```text', text.replace(/```/g, '`\u200b``').trim(), '```'].join('\n');
}

const lastOf = (report: SelfHealReport, tool: string, nth: 'first' | 'last' = 'last') => {
  const hits = report.toolResults.filter((r) => r.toolName === tool);
  return (nth === 'first' ? hits[0] : hits.at(-1))?.output ?? '';
};

const yamlLines = (snapshot: string, needle: RegExp) =>
  snapshot.split('\n').filter((l) => needle.test(l)).map((l) => l.trim());

export interface Evidence {
  snapshotBefore: string[];
  snapshotAfter: string[];
  lint: string[];
  metrics: string[];
  failedRequests: string[];
  consoleErrors: string[];
}

export function extractEvidence(report: SelfHealReport): Evidence {
  const trace = lastOf(report, 'performance_start_trace') || lastOf(report, 'performance_stop_trace');
  return {
    snapshotBefore: yamlLines(lastOf(report, 'browser_snapshot', 'first'), /Like/),
    snapshotAfter: yamlLines(lastOf(report, 'browser_snapshot'), /Like/),
    lint: yamlLines(lastOf(report, 'lint_semantic_markup', 'first'), /"rule"/).map((l) =>
      l.replace(/^.*?"findings":/, '').slice(0, 400),
    ),
    metrics: yamlLines(trace, /^\s*- (LCP|INP|CLS):/).map((l) => l.replace(/, event: .*$/, '')),
    failedRequests: yamlLines(lastOf(report, 'list_network_requests'), /\[(4|5)\d\d\]|\[failed/),
    consoleErrors: yamlLines(lastOf(report, 'list_console_messages'), /\[error\]/),
  };
}

export function renderReport(report: SelfHealReport, patchDiff: string): string {
  const ev = extractEvidence(report);
  const list = (items: string[], empty: string) => (items.length ? items.map((i) => `- \`${i.replace(/`/g, "'")}\``).join('\n') : `- ${empty}`);
  return [
    '# QA agent report (LAB6 ex2, self-healing loop)',
    '',
    `- Page: ${report.pageUrl}`,
    `- Model: ${report.model}`,
    `- Steps used: ${report.totalSteps} (cap 20 per generate call), approval rounds: ${report.rounds}`,
    `- Tool sequence: ${report.toolCalls.join(' → ')}`,
    '',
    '## 1. Accessibility tree (Playwright MCP `browser_snapshot`)',
    '',
    'Before repair:',
    list(ev.snapshotBefore, 'no matching node'),
    '',
    'After the approved repair:',
    list(ev.snapshotAfter, 'no matching node'),
    '',
    '## 2. Source lint (lab6-webdev-tools `lint_semantic_markup`)',
    '',
    list(ev.lint, 'no findings'),
    '',
    '## 3. Performance (Chrome DevTools MCP trace)',
    '',
    list(ev.metrics, 'no trace captured'),
    '',
    'INP needs a real user interaction. A reload trace cannot measure it, so it is not reported.',
    '',
    '## 4. Network waterfall: failed requests',
    '',
    list(ev.failedRequests, 'none'),
    '',
    '## 5. Console errors',
    '',
    list(ev.consoleErrors, 'none'),
    '',
    '## 6. Human approvals',
    '',
    list(report.approvals.map((a) => `${a.toolName}: ${a.approved ? 'APPROVED' : 'DENIED'}`), 'no state-changing tool was requested'),
    '',
    '## 7. Repair patch for review',
    '',
    patchDiff ? ['```diff', patchDiff, '```'].join('\n') : '_No file changed._',
    '',
    '## Agent summary (model text, untrusted)',
    '',
    fence(report.text),
    '',
  ].join('\n');
}

/** Line diff for a small file: enough to show a targeted repair to a reviewer. */
export function lineDiff(file: string, before: string, after: string): string {
  if (before === after) return '';
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const out = [`--- a/${file}`, `+++ b/${file}`];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  let ea = a.length - 1;
  let eb = b.length - 1;
  while (ea >= i && eb >= i && a[ea] === b[eb]) {
    ea -= 1;
    eb -= 1;
  }
  out.push(`@@ -${i + 1},${ea - i + 1} +${i + 1},${eb - i + 1} @@`);
  for (let k = i; k <= ea; k += 1) out.push(`-${a[k]}`);
  for (let k = i; k <= eb; k += 1) out.push(`+${b[k]}`);
  return out.join('\n');
}
