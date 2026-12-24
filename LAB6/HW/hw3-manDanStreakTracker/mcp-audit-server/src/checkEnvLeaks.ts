import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ToolFailure, type Workspace } from './workspace';

/** Provider key formats and legacy endpoints. Values are always redacted in findings. */
const RULES: ReadonlyArray<{ rule: string; pattern: RegExp }> = [
  { rule: 'aws-access-key-id', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { rule: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { rule: 'github-token', pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { rule: 'stripe-secret-key', pattern: /\b[rs]k_live_[A-Za-z0-9]{20,}\b/g },
  { rule: 'slack-token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { rule: 'anthropic-api-key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { rule: 'private-key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/g },
  { rule: 'heroku-url', pattern: /\b[a-z0-9-]+\.herokuapp\.com\b/gi },
];
/** A secret-looking name exposed to the browser bundle by a public prefix. */
const CLIENT_SECRET_ENV = /^\s*((?:VITE|NEXT_PUBLIC|REACT_APP)_[A-Z0-9_]*(?:SECRET|PRIVATE|PASSWORD|TOKEN)[A-Z0-9_]*)\s*=\s*\S+/gm;

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'test-results', 'playwright-report', '.a11y-patches']);
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|html|css|md|txt|sh)$|^\.env(?:\..+)?$/i;
const MAX_FILES = 5000;
const MAX_BYTES = 1024 * 1024;

export interface LeakFinding {
  rule: string;
  file: string;
  line: number;
  preview: string;
}
export interface LeakReport {
  dir: string;
  scannedFiles: number;
  findings: LeakFinding[];
  clean: boolean;
}

export const redact = (value: string): string => (value.length <= 8 ? '****' : `${value.slice(0, 4)}…${'*'.repeat(4)}`);

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue; // never follow links out of the workspace
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(full);
    } else if (entry.isFile() && TEXT_FILE.test(entry.name)) yield full;
  }
}

/** Scans `dir` (relative to the workspace) for hardcoded API keys, secrets, private keys and Heroku URLs. */
export async function checkEnvLeaks(ws: Workspace, dir: string): Promise<LeakReport> {
  const root = ws.resolve(dir);
  if (!(await stat(root)).isDirectory()) throw new ToolFailure('NOT_A_DIRECTORY', `${dir} is not a directory`);
  const findings: LeakFinding[] = [];
  let scannedFiles = 0;
  for await (const file of walk(root)) {
    if (scannedFiles >= MAX_FILES) throw new ToolFailure('TOO_MANY_FILES', `More than ${MAX_FILES} files under ${dir}; scan a narrower directory`);
    if ((await stat(file)).size > MAX_BYTES) continue;
    scannedFiles += 1;
    const text = await readFile(file, 'utf8');
    const lineOf = (index: number) => text.slice(0, index).split('\n').length;
    const shown = ws.display(file);
    for (const { rule, pattern } of RULES) {
      for (const m of text.matchAll(pattern)) findings.push({ rule, file: shown, line: lineOf(m.index), preview: rule === 'heroku-url' ? m[0] : redact(m[0]) });
    }
    if (/^\.env/i.test(path.basename(file))) {
      for (const m of text.matchAll(CLIENT_SECRET_ENV)) findings.push({ rule: 'secret-in-client-env', file: shown, line: lineOf(m.index), preview: `${m[1] ?? ''}=****` });
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { dir: ws.display(root), scannedFiles, findings, clean: findings.length === 0 };
}
