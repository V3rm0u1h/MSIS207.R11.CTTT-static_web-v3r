import { execFile } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parse } from '@babel/parser';
import type { McpServer } from '@modelcontextprotocol/server';
import ignore from 'ignore';
import * as z from 'zod/v4';
import { toPosix, type Workspace } from '../server/workspace.js';
import { guard, ok, type ToolContext } from './context.js';

const run = promisify(execFile);

export type Severity = 'high' | 'medium' | 'info';
export type SecretRule =
  // regex pass (raw text, comments included)
  | 'aws-access-key-id'
  | 'google-api-key'
  | 'github-token'
  | 'stripe-live-key'
  | 'slack-token'
  | 'anthropic-api-key'
  | 'private-key-block'
  | 'jwt'
  // AST pass (JS/TS semantics)
  | 'hardcoded-secret'
  | 'bearer-token-literal'
  | 'secret-in-client-env'
  | 'secret-logged'
  // config files (JSON / YAML / TOML / INI)
  | 'config-hardcoded-secret'
  // .env exposure
  | 'env-file-tracked'
  | 'env-file-not-gitignored'
  | 'env-file-ignored';

export interface SecretFinding {
  severity: Severity;
  rule: SecretRule;
  source: 'regex' | 'ast' | 'git';
  file: string;
  line: number;
  /** Redacted preview: first 4 characters then a mask. The secret itself is never returned. */
  preview: string;
  message: string;
}

export interface SecretScanReport {
  root: string;
  scannedFiles: number;
  astParsedFiles: number;
  envFiles: Array<{ file: string; tracked: boolean; gitignored: boolean }>;
  findings: SecretFinding[];
  passed: boolean;
}

const TEXT_EXT = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|ini|html?|vue|svelte|md|txt|sh|py|cfg|conf|properties)$/i;
const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/i;
const CONFIG_EXT = /\.(?:json|ya?ml|toml|ini|cfg|conf|properties)$/i;
const LOCKFILE = /^(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock)$/i;
const ENV_NAME = /^\.env(?:\..+)?$/;
const ENV_TEMPLATE = /^\.env\.(?:example|sample|template|dist)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.next', 'test-results', 'playwright-report', '.a11y-patches']);
const MAX_BYTES = 512 * 1024;
const MAX_FILES = 5000;

const TOKEN_RULES: ReadonlyArray<{ rule: SecretRule; re: RegExp; label: string }> = [
  { rule: 'aws-access-key-id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, label: 'AWS access key id' },
  { rule: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, label: 'Google API key' },
  { rule: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, label: 'GitHub token' },
  { rule: 'stripe-live-key', re: /\b[sr]k_live_[0-9A-Za-z]{24,}\b/g, label: 'Stripe live secret key' },
  { rule: 'slack-token', re: /\bxox[abprs]-[0-9A-Za-z-]{10,}\b/g, label: 'Slack token' },
  { rule: 'anthropic-api-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g, label: 'Anthropic API key' },
  { rule: 'private-key-block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g, label: 'PEM private key' },
  { rule: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, label: 'JSON Web Token' },
];

export const SECRET_NAME = /(?:api[_-]?key|secret|token|passw(?:or)?d|client[_-]?secret|private[_-]?key|auth[_-]?key|credential)/i;
const PUBLIC_ENV = /^(?:VITE_|NEXT_PUBLIC_|REACT_APP_|PUBLIC_|EXPO_PUBLIC_|NUXT_PUBLIC_)/;
const PLACEHOLDER = /^(?:demo|local|test|example|sample|dummy|fake|placeholder|changeme|your|xxx|todo|<|\$\{)|(?:x{4,}|\*{4,}|example|placeholder|changeme)$/i;

export const redact = (value: string): string => `${value.slice(0, 4)}${'*'.repeat(Math.max(4, Math.min(12, value.length - 4)))}`;
export const isPlaceholder = (value: string): boolean => value.trim() === '' || PLACEHOLDER.test(value.trim());
/**
 * kebab/snake enum words ('not-applicable', 'user-approval', 'read_only') are
 * identifiers, not credentials: a secret-named key such as scan_env_secrets
 * mapped to a policy value must not be reported as a leak.
 */
export const isEnumWord = (value: string): boolean => /^[a-z]+(?:[-_][a-z]+)+$/.test(value);
const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length;

/** Regex pass: provider token shapes anywhere in the text, comments included. */
export function scanTextTokens(file: string, text: string): SecretFinding[] {
  const out: SecretFinding[] = [];
  for (const { rule, re, label } of TOKEN_RULES) {
    for (const m of text.matchAll(re)) {
      out.push({ severity: 'high', rule, source: 'regex', file, line: lineAt(text, m.index), preview: redact(m[0]), message: `${label} exposed in source` });
    }
  }
  return out;
}

/** .env content: real-looking values for secret-named keys. */
export function scanEnvText(file: string, text: string): SecretFinding[] {
  const out: SecretFinding[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
    if (!m) return;
    const key = m[1] ?? '';
    const value = (m[2] ?? '').replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '');
    if (!SECRET_NAME.test(key) || isPlaceholder(value)) return;
    if (PUBLIC_ENV.test(key)) {
      out.push({ severity: 'high', rule: 'secret-in-client-env', source: 'regex', file, line: i + 1, preview: redact(value), message: `${key} is a secret with a browser-exposed prefix; bundlers inline it into client code` });
    }
  });
  return out;
}

/** Config files: a secret-named key assigned a literal value ("clientSecret": "...", password: ..., api_key = ...). */
export function scanConfigText(file: string, text: string): SecretFinding[] {
  const out: SecretFinding[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const m = /^\s*(?:-\s+)?["']?([A-Za-z_][\w.-]*)["']?\s*[:=]\s*["']?([^"'\s,#]{8,})["']?\s*,?\s*(?:#.*)?$/.exec(raw);
    if (!m) return;
    const key = m[1] ?? '';
    const value = m[2] ?? '';
    const leaf = key.split('.').at(-1) ?? key;
    if (!SECRET_NAME.test(leaf) || isPlaceholder(value) || isEnumWord(value) || /^(?:true|false|null|\d+)$/i.test(value) || /^(?:\$\{|%\(|\{\{|env\()/i.test(value)) return;
    out.push({ severity: 'high', rule: 'config-hardcoded-secret', source: 'regex', file, line: i + 1, preview: redact(value), message: `${key} holds a literal credential in a config file; load it from the environment or a secret manager` });
  });
  return out;
}

interface AstNode {
  type: string;
  loc?: { start: { line: number } } | null;
  [key: string]: unknown;
}

const isNode = (v: unknown): v is AstNode => typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';

function walk(node: AstNode, visit: (n: AstNode) => void): void {
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra' || key === 'comments' || key === 'leadingComments' || key === 'trailingComments') continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) walk(child, visit);
    } else if (isNode(value)) {
      walk(value, visit);
    }
  }
}

/** Static string value of a literal (or a template literal without expressions). */
function staticString(node: unknown): string | null {
  if (!isNode(node)) return null;
  if (node.type === 'StringLiteral' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && Array.isArray(node.expressions) && node.expressions.length === 0 && Array.isArray(node.quasis)) {
    const first = node.quasis[0] as { value?: { cooked?: unknown } } | undefined;
    return typeof first?.value?.cooked === 'string' ? first.value.cooked : null;
  }
  return null;
}

function keyName(node: unknown): string | null {
  if (!isNode(node)) return null;
  if (node.type === 'Identifier' && typeof node.name === 'string') return node.name;
  if (node.type === 'StringLiteral' && typeof node.value === 'string') return node.value;
  if (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') return keyName(node.property);
  return null;
}

/** `import.meta.env.X` / `process.env.X` → "X". */
function envVarName(node: AstNode): string | null {
  if (node.type !== 'MemberExpression' || node.computed === true) return null;
  const object = node.object;
  if (!isNode(object) || object.type !== 'MemberExpression') return null;
  const objectKey = keyName(object.property);
  if (objectKey !== 'env') return null;
  const base = object.object;
  const isImportMeta = isNode(base) && base.type === 'MetaProperty';
  const isProcess = isNode(base) && base.type === 'Identifier' && base.name === 'process';
  return isImportMeta || isProcess ? keyName(node.property) : null;
}

/**
 * AST pass over JS/TS/JSX: semantics a regex cannot see reliably.
 * - hardcoded-secret: a secret-named variable/property/assignment given a real-looking string literal.
 * - bearer-token-literal: "Bearer <token>" written into code.
 * - secret-in-client-env: import.meta.env.VITE_*SECRET* (inlined into the browser bundle).
 * - secret-logged: console.* called with a secret-named value (unmasked token in logs).
 * Returns null when the file does not parse (the regex pass still covered it).
 */
export function scanCodeAst(file: string, code: string): SecretFinding[] | null {
  let ast: AstNode;
  try {
    ast = parse(code, { sourceType: 'unambiguous', errorRecovery: true, plugins: ['typescript', 'jsx'] }) as unknown as AstNode;
  } catch {
    return null;
  }
  const out: SecretFinding[] = [];
  const line = (n: AstNode) => n.loc?.start.line ?? 1;
  const hardcoded = (name: string | null, valueNode: unknown, at: AstNode) => {
    const value = staticString(valueNode);
    if (name === null || value === null || !SECRET_NAME.test(name) || value.length < 12 || /\s/.test(value) || isPlaceholder(value) || isEnumWord(value)) return;
    out.push({ severity: 'high', rule: 'hardcoded-secret', source: 'ast', file, line: line(at), preview: redact(value), message: `"${name}" is assigned a hardcoded secret; read it from server-side environment instead` });
  };

  walk(ast, (n) => {
    switch (n.type) {
      case 'VariableDeclarator':
        hardcoded(keyName(n.id), n.init, n);
        break;
      case 'ObjectProperty':
      case 'ClassProperty':
      case 'PropertyDefinition':
        hardcoded(keyName(n.key), n.value, n);
        break;
      case 'AssignmentExpression':
        hardcoded(keyName(n.left), n.right, n);
        break;
      case 'StringLiteral':
      case 'TemplateLiteral': {
        const value = staticString(n);
        const m = value === null ? null : /^Bearer\s+([A-Za-z0-9._~+/=-]{16,})$/.exec(value);
        if (m?.[1] && !isPlaceholder(m[1])) {
          out.push({ severity: 'high', rule: 'bearer-token-literal', source: 'ast', file, line: line(n), preview: redact(m[1]), message: 'An unmasked bearer token is written into the code' });
        }
        break;
      }
      case 'MemberExpression': {
        const name = envVarName(n);
        if (name !== null && PUBLIC_ENV.test(name) && SECRET_NAME.test(name) && !/PUBLIC_?KEY|PUBLISHABLE/i.test(name)) {
          out.push({ severity: 'high', rule: 'secret-in-client-env', source: 'ast', file, line: line(n), preview: name, message: `${name} has a browser-exposed prefix; its value is inlined into the client bundle` });
        }
        break;
      }
      case 'CallExpression': {
        const callee = n.callee;
        if (!isNode(callee) || callee.type !== 'MemberExpression' || !isNode(callee.object) || callee.object.type !== 'Identifier' || callee.object.name !== 'console') break;
        const args = Array.isArray(n.arguments) ? n.arguments.filter(isNode) : [];
        const leaked = args.map((a) => (a.type === 'MemberExpression' ? (envVarName(a) ?? keyName(a)) : keyName(a))).find((k) => k !== null && SECRET_NAME.test(k));
        if (leaked) {
          out.push({ severity: 'medium', rule: 'secret-logged', source: 'ast', file, line: line(n), preview: leaked, message: `console.${keyName(callee.property) ?? 'log'} prints "${leaked}" unmasked` });
        }
        break;
      }
    }
  });
  return out;
}

async function listFiles(root: string, start: string): Promise<string[]> {
  const out: string[] = [];
  const visit = async (dir: string): Promise<void> => {
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (out.length >= MAX_FILES) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await visit(full);
      } else if (entry.isFile()) {
        out.push(full);
      }
    }
  };
  const info = await stat(start);
  if (info.isFile()) return [start];
  await visit(start);
  void root;
  return out;
}

async function gitTracked(root: string, files: string[]): Promise<Set<string>> {
  if (files.length === 0) return new Set();
  try {
    const { stdout } = await run('git', ['-C', root, 'ls-files', '--', ...files.map((f) => toPosix(path.relative(root, f)))], { windowsHide: true });
    return new Set(stdout.split(/\r?\n/).filter(Boolean).map((p) => toPosix(path.normalize(p))));
  } catch {
    return new Set(); // not a git repository: nothing is tracked
  }
}

async function loadGitignore(root: string) {
  const ig = ignore();
  try {
    ig.add(await readFile(path.join(root, '.gitignore'), 'utf8'));
  } catch {
    // no .gitignore: nothing is ignored
  }
  return ig;
}

/** Read-only scan of a workspace subtree. Never writes, never returns a full secret. */
export async function scanEnvSecrets(ws: Workspace, relativePath = '.'): Promise<SecretScanReport> {
  const start = await ws.resolveExisting(relativePath);
  const files = await listFiles(ws.root, start);
  const findings: SecretFinding[] = [];
  const envPaths: string[] = [];
  let scanned = 0;
  let parsed = 0;

  for (const file of files) {
    const base = path.basename(file);
    const rel = ws.display(file);
    const isEnv = ENV_NAME.test(base);
    if (isEnv) envPaths.push(file);
    if (!isEnv && !TEXT_EXT.test(base)) continue;
    const info = await stat(file);
    if (info.size > MAX_BYTES) continue;
    const text = await readFile(file, 'utf8');
    scanned += 1;
    findings.push(...scanTextTokens(rel, text));
    if (isEnv && !ENV_TEMPLATE.test(base)) findings.push(...scanEnvText(rel, text));
    if (CONFIG_EXT.test(base) && !LOCKFILE.test(base)) findings.push(...scanConfigText(rel, text));
    if (CODE_EXT.test(base)) {
      const ast = scanCodeAst(rel, text);
      if (ast !== null) {
        parsed += 1;
        findings.push(...ast);
      }
    }
  }

  const tracked = await gitTracked(ws.root, envPaths);
  const ig = await loadGitignore(ws.root);
  const envFiles = envPaths
    .filter((f) => !ENV_TEMPLATE.test(path.basename(f)))
    .map((f) => {
      const rel = ws.display(f);
      return { file: rel, tracked: tracked.has(rel), gitignored: ig.ignores(rel) };
    });
  for (const env of envFiles) {
    if (env.tracked) {
      findings.push({ severity: 'high', rule: 'env-file-tracked', source: 'git', file: env.file, line: 1, preview: env.file, message: 'This .env file is committed to git; rotate its secrets and remove it from history' });
    } else if (!env.gitignored) {
      findings.push({ severity: 'high', rule: 'env-file-not-gitignored', source: 'git', file: env.file, line: 1, preview: env.file, message: 'This uncommitted .env file is not in .gitignore; the next "git add ." would commit it' });
    } else {
      findings.push({ severity: 'info', rule: 'env-file-ignored', source: 'git', file: env.file, line: 1, preview: env.file, message: 'Uncommitted .env file, correctly git-ignored' });
    }
  }

  // One finding per (rule, file, line): the regex and AST passes can both see the same literal.
  const seen = new Set<string>();
  const unique = findings.filter((f) => {
    const key = `${f.file}:${f.line}:${f.preview}`;
    if (seen.has(key) && f.source === 'ast') return false;
    seen.add(key);
    return true;
  });
  unique.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { root: ws.display(start), scannedFiles: scanned, astParsedFiles: parsed, envFiles, findings: unique, passed: !unique.some((f) => f.severity !== 'info') };
}

const relPath = z.string().min(1).max(260).describe('Path relative to the workspace root, e.g. "." or "src/App.tsx"');

export const ScanInput = z.object({ path: relPath.default('.') }).strict();
export const ScanOutput = z.object({
  root: z.string(),
  scannedFiles: z.number().int().nonnegative(),
  astParsedFiles: z.number().int().nonnegative(),
  envFiles: z.array(z.object({ file: z.string(), tracked: z.boolean(), gitignored: z.boolean() })),
  findings: z.array(
    z.object({
      severity: z.enum(['high', 'medium', 'info']),
      rule: z.string(),
      source: z.enum(['regex', 'ast', 'git']),
      file: z.string(),
      line: z.number().int().positive(),
      preview: z.string(),
      message: z.string(),
    }),
  ),
  passed: z.boolean(),
});

/** Tool 1 of the HW5 contract: read-only static scan, autonomous execution permitted. */
export function registerScanEnvSecretsTool(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'scan_env_secrets',
    {
      title: 'Scan for leaked credentials',
      description:
        'READ-ONLY. Static scan of .env files, config files and source directories for leaked credentials: API-key regexes over raw text, unmasked tokens and browser-exposed secret env vars (AST over JS/TS), and .env files that are committed or not git-ignored. Secrets are always redacted in the output.',
      inputSchema: ScanInput,
      outputSchema: ScanOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ path: target }) =>
      guard(ctx.log, 'scan_env_secrets', async () => {
        const report = await scanEnvSecrets(ctx.ws, target);
        const high = report.findings.filter((f) => f.severity === 'high').length;
        return ok({ ...report }, `${report.root}: ${report.scannedFiles} files, ${high} high-severity finding(s)`);
      }),
  );
}
