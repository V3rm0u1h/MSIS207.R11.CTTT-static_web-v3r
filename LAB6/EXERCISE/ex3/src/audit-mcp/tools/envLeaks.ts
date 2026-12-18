import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import ignore from 'ignore';
import { toPosix, walkFiles } from '../fsWalk.js';

const run = promisify(execFile);

export type Severity = 'high' | 'medium' | 'info';
export type LeakRule =
  | 'aws-access-key-id'
  | 'google-api-key'
  | 'github-token'
  | 'stripe-live-key'
  | 'slack-token'
  | 'private-key-block'
  | 'hardcoded-secret-assignment'
  | 'secret-in-browser-env'
  | 'env-file-not-gitignored';

export interface LeakFinding {
  severity: Severity;
  rule: LeakRule;
  file: string;
  line: number;
  /** Redacted: first 4 characters of the value, then a mask. Never the secret itself. */
  preview: string;
  message: string;
}

export interface EnvLeakReport {
  scannedFiles: number;
  envFiles: Array<{ file: string; gitignored: boolean }>;
  findings: LeakFinding[];
  passed: boolean;
}

const TEXT_EXT = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|ini|properties|md|html?|vue|svelte|py|sh|txt|cfg|conf)$/i;
const ENV_NAME = /^\.env(?:\..+)?$/;
const ENV_TEMPLATE = /^\.env\.(?:example|sample|template|dist)$/i;
const MAX_BYTES = 512 * 1024;

const TOKEN_RULES: Array<{ rule: LeakRule; re: RegExp; message: string }> = [
  { rule: 'aws-access-key-id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, message: 'AWS access key id' },
  { rule: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, message: 'Google API key' },
  { rule: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, message: 'GitHub token' },
  { rule: 'stripe-live-key', re: /\b[sr]k_live_[0-9A-Za-z]{24,}\b/g, message: 'Stripe live secret key' },
  { rule: 'slack-token', re: /\bxox[abprs]-[0-9A-Za-z-]{10,}\b/g, message: 'Slack token' },
  { rule: 'private-key-block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g, message: 'PEM private key' },
];

const SECRET_NAME = /(?:api[_-]?key|secret|token|passw(?:or)?d|client[_-]?secret|private[_-]?key|auth[_-]?key)/i;
const ASSIGNMENT = /\b([A-Za-z_][\w-]*)\s*[:=]\s*(['"`])([^'"`\s]{12,})\2/g;
const PLACEHOLDER = /^(?:demo|local|test|example|sample|dummy|fake|placeholder|changeme|your|xxx|todo|<)|(?:x{4,}|\*{4,}|example|placeholder|changeme)$|^\$\{|process\.env|import\.meta\.env/i;

export const redact = (value: string) => `${value.slice(0, 4)}${'*'.repeat(Math.max(4, Math.min(12, value.length - 4)))}`;

export function isPlaceholder(value: string): boolean {
  return value.trim() === '' || PLACEHOLDER.test(value.trim());
}

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** Pure scanner for one file's text (exported for unit tests). */
export function scanText(file: string, text: string): LeakFinding[] {
  const findings: LeakFinding[] = [];
  for (const { rule, re, message } of TOKEN_RULES) {
    for (const m of text.matchAll(re)) {
      findings.push({ severity: 'high', rule, file, line: lineAt(text, m.index), preview: redact(m[0]), message: `${message} committed in source` });
    }
  }
  const isEnv = ENV_NAME.test(path.posix.basename(file));
  if (isEnv) {
    text.split(/\r?\n/).forEach((raw, i) => {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
      if (!m) return;
      const key = m[1] ?? '';
      const value = (m[2] ?? '').replace(/^['"]|['"]$/g, '').replace(/\s+#.*$/, '');
      if (!SECRET_NAME.test(key) || isPlaceholder(value)) return;
      if (/^(?:VITE|NEXT_PUBLIC|REACT_APP|PUBLIC)_/.test(key) && /(SECRET|PRIVATE|PASSWORD)/.test(key)) {
        findings.push({ severity: 'high', rule: 'secret-in-browser-env', file, line: i + 1, preview: redact(value), message: `${key} is shipped to the browser bundle` });
      } else {
        findings.push({ severity: 'medium', rule: 'hardcoded-secret-assignment', file, line: i + 1, preview: redact(value), message: `${key} has a real-looking value in an env file` });
      }
    });
  } else {
    for (const m of text.matchAll(ASSIGNMENT)) {
      const name = m[1] ?? '';
      const value = m[3] ?? '';
      if (!SECRET_NAME.test(name) || isPlaceholder(value)) continue;
      if (findings.some((f) => f.line === lineAt(text, m.index) && f.severity === 'high')) continue;
      findings.push({ severity: 'high', rule: 'hardcoded-secret-assignment', file, line: lineAt(text, m.index), preview: redact(value), message: `${name} is a hardcoded secret literal` });
    }
  }
  return findings;
}

async function gitCheckIgnore(cwd: string, file: string): Promise<boolean | undefined> {
  try {
    await run('git', ['check-ignore', '-q', '--no-index', file], { cwd });
    return true;
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === 1) return false;
    return undefined; // not a git repo / git missing -> fall back to .gitignore parsing
  }
}

/** Fallback when the root is not inside a git work tree: apply every .gitignore from root down. */
async function gitignoreChain(root: string, file: string): Promise<boolean> {
  const rel = path.relative(root, file);
  const parts = rel.split(path.sep);
  let ignored = false;
  for (let depth = 0; depth < parts.length; depth += 1) {
    const dir = path.join(root, ...parts.slice(0, depth));
    let content: string;
    try {
      content = await readFile(path.join(dir, '.gitignore'), 'utf8');
    } catch {
      continue;
    }
    const ig = ignore().add(content);
    const sub = toPosix(path.relative(dir, file));
    const result = ig.test(sub);
    if (result.ignored) ignored = true;
    if (result.unignored) ignored = false;
  }
  return ignored;
}

export async function scanEnvLeaks(root: string, target: string): Promise<EnvLeakReport> {
  const files = await walkFiles(target, (f) => TEXT_EXT.test(f) || ENV_NAME.test(path.basename(f)));
  const findings: LeakFinding[] = [];
  const envFiles: EnvLeakReport['envFiles'] = [];
  for (const file of files) {
    const rel = toPosix(path.relative(root, file));
    if ((await stat(file)).size > MAX_BYTES) continue;
    const text = await readFile(file, 'utf8');
    findings.push(...scanText(rel, text));
    const name = path.basename(file);
    if (ENV_NAME.test(name) && !ENV_TEMPLATE.test(name)) {
      const gitignored = (await gitCheckIgnore(path.dirname(file), file)) ?? (await gitignoreChain(root, file));
      envFiles.push({ file: rel, gitignored });
      if (!gitignored) {
        const hasRealSecret = findings.some((f) => f.file === rel && f.severity !== 'info');
        findings.push({
          severity: hasRealSecret ? 'high' : 'info',
          rule: 'env-file-not-gitignored',
          file: rel,
          line: 1,
          preview: '',
          message: hasRealSecret
            ? `${name} holds secret-looking values and is not covered by .gitignore`
            : `${name} is not git-ignored (only placeholder values found; keep it that way)`,
        });
      }
    }
  }
  const order: Record<Severity, number> = { high: 0, medium: 1, info: 2 };
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || order[a.severity] - order[b.severity]);
  return { scannedFiles: files.length, envFiles, findings, passed: !findings.some((f) => f.severity !== 'info') };
}
