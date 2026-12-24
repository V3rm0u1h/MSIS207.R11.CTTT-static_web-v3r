import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROJECT_ROOT } from '../config.js';
import { Workspace } from '../server/workspace.js';
import { FAKE, plantedWorkspace, tempWorkspace } from '../test/helpers.js';
import { scanCodeAst, scanConfigText, scanEnvSecrets, scanTextTokens, type SecretScanReport } from './scanEnvSecrets.js';

async function snapshot(root: string): Promise<string[]> {
  const out: string[] = [];
  const visit = async (dir: string) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await visit(full);
      else out.push(`${path.relative(root, full)}:${(await stat(full)).mtimeMs}:${(await readFile(full)).length}`);
    }
  };
  await visit(root);
  return out.sort();
}

describe('scan_env_secrets on a planted workspace', () => {
  let ws: Awaited<ReturnType<typeof plantedWorkspace>>;
  let report: SecretScanReport;
  let before: string[];
  beforeAll(async () => {
    ws = await plantedWorkspace();
    before = await snapshot(ws.root);
    report = await scanEnvSecrets(new Workspace(ws.root));
  });
  afterAll(() => ws.dispose());

  const has = (rule: string, file: string) => report.findings.some((f) => f.rule === rule && f.file === file);

  it('regex pass: provider keys anywhere in text, including comments and shell scripts', () => {
    expect(has('aws-access-key-id', 'src/config.ts')).toBe(true); // inside a comment
    expect(has('google-api-key', 'src/config.ts')).toBe(true);
    expect(has('github-token', 'scripts/deploy.sh')).toBe(true);
  });

  it('AST pass: hardcoded secret, bearer literal, browser-exposed secret env var, secret logged', () => {
    const client = report.findings.filter((f) => f.file === 'src/client.ts');
    expect(client.map((f) => `${f.rule}@${f.line}`)).toEqual(['hardcoded-secret@1', 'bearer-token-literal@4', 'secret-in-client-env@5', 'secret-logged@7']);
    expect(client.every((f) => f.source === 'ast')).toBe(true);
  });

  it('config pass: a literal credential under a secret-named key in JSON; placeholders, numbers and ${VAR} refs in YAML are ignored', () => {
    const config = report.findings.filter((f) => f.file.startsWith('config/'));
    expect(config.map((f) => `${f.file}:${f.rule}@${f.line}`)).toEqual(['config/app.json:config-hardcoded-secret@4']);
    expect(config[0]?.preview).toMatch(/^s3cr\*+$/);
  });

  it('ignores env reads, placeholders and public config (no false positives)', () => {
    const lines = report.findings.filter((f) => f.file === 'src/client.ts').map((f) => f.line);
    for (const clean of [2, 3, 6]) expect(lines).not.toContain(clean);
  });

  it('.env exposure: tracked → high, not ignored → high, ignored → info, templates skipped', () => {
    expect(report.envFiles).toEqual([
      { file: '.env', tracked: false, gitignored: false },
      { file: '.env.local', tracked: false, gitignored: true },
      { file: '.env.production', tracked: true, gitignored: false },
    ]);
    expect(has('env-file-not-gitignored', '.env')).toBe(true);
    expect(has('env-file-ignored', '.env.local')).toBe(true);
    expect(has('env-file-tracked', '.env.production')).toBe(true);
    expect(has('secret-in-client-env', '.env.production')).toBe(true);
    expect(report.passed).toBe(false);
  });

  it('never returns a full secret: every value is redacted', () => {
    const json = JSON.stringify(report);
    for (const secret of Object.values(FAKE)) expect(json).not.toContain(secret);
    expect(report.findings.find((f) => f.rule === 'aws-access-key-id')?.preview).toMatch(/^AKIA\*{4,}$/);
  });

  it('is read-only: no file is created, changed or touched', async () => {
    expect(await snapshot(ws.root)).toEqual(before);
  });
});

describe('scan_env_secrets units', () => {
  it('policy maps keyed by secret-named tools are not leaks (kebab/snake enum values), real values still are', () => {
    const code = `export const TOOL_APPROVAL = { scan_env_secrets: 'not-applicable', rotate_api_token: 'user-approval' };\nconst apiSecret = 'Zq8-not-applicable-x';\n`;
    expect(scanCodeAst('a.ts', code)?.map((f) => `${f.rule}@${f.line}`)).toEqual(['hardcoded-secret@2']);
    const json = ['{', '  "client_secret": "user-approval",', '  "apiToken": "Tk_93xLq0P2mWv8"', '}'].join('\n');
    expect(scanConfigText('c.json', json).map((f) => `${f.rule}@${f.line}`)).toEqual(['config-hardcoded-secret@3']);
  });

  it('this project itself scans clean (the scanner does not flag its own approval policy)', async () => {
    const report = await scanEnvSecrets(new Workspace(PROJECT_ROOT), 'src');
    expect(report.findings).toEqual([]);
  });

  it('the fixture site is clean', async () => {
    const ws = await tempWorkspace();
    try {
      const report = await scanEnvSecrets(new Workspace(ws.root));
      expect(report.findings).toEqual([]);
      expect(report.passed).toBe(true);
      expect(report.astParsedFiles).toBe(1);
    } finally {
      await ws.dispose();
    }
  });

  it('AST sees what regex cannot: a secret-named literal with no provider prefix', () => {
    const code = `export default { clientSecret: "${FAKE.hardcoded}" };`;
    expect(scanTextTokens('a.ts', code)).toEqual([]);
    expect(scanCodeAst('a.ts', code)?.map((f) => f.rule)).toEqual(['hardcoded-secret']);
  });

  it('AST does not flag secret words inside comments or unrelated strings', () => {
    expect(scanCodeAst('a.ts', `// const apiSecret = "${FAKE.hardcoded}";\nconst label = "apiSecret value is set";`)).toEqual([]);
  });

  it('refuses paths outside the workspace', async () => {
    const ws = await tempWorkspace();
    try {
      await expect(scanEnvSecrets(new Workspace(ws.root), '../')).rejects.toMatchObject({ code: 'OUTSIDE_WORKSPACE' });
    } finally {
      await ws.dispose();
    }
  });
});
