import type { FeedAuditResult } from './runFeedAudit.js';

const code = (s: string) => `\`${s.replace(/`/g, "'")}\``;
const fenced = (lang: string, s: string) => ['```' + lang, s.replace(/```/g, '`\u200b``').trimEnd(), '```'].join('\n');

/** Markdown report. Snapshot text comes from the page (untrusted) and is only ever fenced or code-quoted. */
export function renderFeedAuditReport(r: FeedAuditResult): string {
  const lines: string[] = [
    '# Sprint 3: Playwright MCP snapshot audit of the Sprint 1 Social Feed',
    '',
    `- Target: ${r.feedUrl} (LAB6/EXERCISE/ex0 on its local stack: Auth Emulator, in-memory Mongo, local Pusher)`,
    `- Result: **${r.passed ? 'PASS' : 'FAIL'}**`,
    `- Browser console over the whole run: ${r.console.errors} errors, ${r.console.warnings} warnings`,
    '',
    '## Live DOM (accessibility tree via `browser_snapshot`)',
    '',
    '| State | Roles in tree | Findings |',
    '|---|---|---|',
    ...r.states.map(
      (s) =>
        `| ${s.state} | ${Object.entries(s.roles).map(([k, v]) => `${k} ${v}`).join(', ')} | ${s.findings.length === 0 ? 'none' : s.findings.map((f) => `${f.severity} ${f.rule} (${f.wcag}) ${code(f.node)}`).join('<br>')} |`,
    ),
    '',
    'Checks per state: every button/link/textbox/checkbox/etc. has an accessible name, images have alternatives, dialogs are named, banner/main/navigation landmarks exist, exactly one h1 with no skipped heading levels, and no action word ("Like", "Share", ...) is exposed as plain generic text.',
    '',
    '## Source audit (Sprint 3 MCP server over stdio, `AUDIT_ROOT=LAB6/EXERCISE/ex0`)',
    '',
    `- \`check_env_leaks\`: ${r.envLeaks.passed ? 'PASS' : 'FAIL'} (${r.envLeaks.scannedFiles} files, isError=${r.envLeaksIsError})`,
    ...r.envLeaks.findings.map((f) => `  - ${f.severity} ${f.rule} ${code(`${f.file}:${f.line}`)}: ${f.message}`),
    `- \`audit_wcag_buttons\`: ${r.wcag.passed ? 'PASS' : 'FAIL'} (${r.wcag.buttonsFound} buttons in ${r.wcag.filesScanned} files, isError=${r.wcagIsError})`,
    ...r.wcag.findings.map((f) => `  - ${f.rule} (${f.wcag}) ${code(`${f.file}:${f.line}:${f.column}`)}`),
    '',
  ];
  const last = r.states.at(-1);
  if (last) {
    lines.push('## Signed-in snapshot (evidence)', '', fenced('yaml', last.yaml), '');
  }
  return lines.join('\n');
}
