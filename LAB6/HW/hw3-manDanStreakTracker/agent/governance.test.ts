import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOPBACK } from '../mcp-audit-server/src/originGuard';
import { SERVER_INFO, TOOL_NAMES } from '../mcp-audit-server/src/server';
import { AGENT_TOOL_NAMES, MAX_STEPS, QA_INSTRUCTIONS, TOOL_APPROVAL } from './qaAgent';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const agentsMd = read('AGENTS.md');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string>; dependencies: Record<string, string>; devDependencies: Record<string, string> };
const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { version?: string }> };
const installed = (name: string) => lock.packages[`node_modules/${name}`]?.version ?? '';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === 'node_modules') return [];
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
/** Code without comments, so rules check code rather than prose. */
const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const sourceFiles = ['src', 'server', 'mcp-audit-server', 'agent'].flatMap((d) => walk(path.join(ROOT, d))).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join('/');

describe('AGENTS.md matches the running configuration', () => {
  it('states the step budget, approval map and instructions the agent uses', () => {
    expect(agentsMd).toContain(`**\`stopWhen: isStepCount(${String(MAX_STEPS)})\`**`);
    const approval = Object.entries(TOOL_APPROVAL).map(([k, v]) => `${k}: '${v}'`).join(', ');
    expect(agentsMd).toContain(`**\`toolApproval: { ${approval} }\`**`);
    expect(agentsMd).toContain(`**${QA_INSTRUCTIONS.split('\n')[0] ?? ''}**`);
    const source = code(path.join(ROOT, 'agent', 'qaAgent.ts'));
    expect(source).toMatch(/stopWhen: isStepCount\(MAX_STEPS\)/);
    expect(source).toMatch(/toolApproval: TOOL_APPROVAL/);
  });

  it('lists every agent tool and MCP tool with its permission', () => {
    for (const name of [...AGENT_TOOL_NAMES, ...TOOL_NAMES]) expect(agentsMd).toContain(`\`${name}\``);
    expect(agentsMd).toMatch(/\| `applyPatch` \| `apply_patch` \| \*\*mutating\*\*/);
    expect(agentsMd).toMatch(/\| `scanSecrets` \| `check_env_leaks` \| \*\*read-only\*\*/);
    expect(agentsMd).toMatch(/\| `auditWcag` \| `audit_wcag` \| \*\*read-only\*\*/);
    expect(SERVER_INFO).toEqual({ name: 'mcp-audit-server', version: '2.0.0' });
    expect(agentsMd).toContain(`binds **${LOOPBACK}**`);
  });

  it('the verification pipeline names commands that exist', () => {
    expect(agentsMd).toContain('**`npm run typecheck`**');
    expect(agentsMd).toContain('**`npm run test`**');
    expect(agentsMd).toContain('**`npx playwright test`**');
    expect(pkg.scripts['typecheck']).toBe('tsc --noEmit');
    expect(pkg.scripts['test']).toBe('vitest run');
    expect(Object.keys(pkg.devDependencies)).toContain('@playwright/test');
    const ci = read('../../../.github/workflows/ci.yml');
    for (const step of ['npm run typecheck', 'npm run lint', 'npm run test', 'npx playwright test']) expect(ci).toContain(step);
  });

  it('the approved stack is what is installed', () => {
    for (const label of ['React 19', 'TypeScript strict', 'Zod v4', 'Express 5', 'Mongoose 8', 'Cloudflare R2 / AWS S3 Presigner']) expect(agentsMd).toContain(`**${label}**`);
    expect(installed('react')).toMatch(/^19\./);
    expect(installed('zod')).toMatch(/^4\./);
    expect(installed('express')).toMatch(/^5\./);
    expect(installed('mongoose')).toMatch(/^8\./);
    expect(pkg.dependencies).toHaveProperty('@aws-sdk/s3-request-presigner');
    const tsconfig = read('tsconfig.json');
    for (const flag of ['strict', 'noUncheckedIndexedAccess', 'exactOptionalPropertyTypes']) expect(tsconfig).toMatch(new RegExp(`"${flag}":\\s*true`));
  });
});

describe('AGENTS.md forbidden patterns are absent', () => {
  it('scans every source folder', () => expect(sourceFiles.length).toBeGreaterThan(60));

  it('no GridFS upload stack, anywhere in the dependency tree', () => {
    for (const name of ['gridfs-stream', 'multer-gridfs-storage']) {
      expect(Object.keys(lock.packages).filter((k) => k.endsWith(`node_modules/${name}`))).toEqual([]);
      expect(sourceFiles.filter((f) => code(f).includes(`'${name}'`)).map(rel)).toEqual([]);
    }
  });

  it('no ReactDOM.render / hydrate and no Firebase v8 client SDK', () => {
    expect(sourceFiles.filter((f) => /ReactDOM\.(render|hydrate)\b|from ['"]react-dom['"]/.test(code(f))).map(rel)).toEqual([]);
    expect(sourceFiles.filter((f) => /from ['"]firebase['"]|from ['"]firebase\/compat/.test(code(f))).map(rel)).toEqual([]);
    expect(installed('firebase')).not.toMatch(/^[0-8]\./);
  });

  it('only dev-only env files are tracked, and the rule is in .gitignore', () => {
    const ignore = read('.gitignore');
    expect(ignore).toMatch(/^\.env\*?$/m);
    for (const allowed of ['!.env.example', '!.env.stack', '!.env.static']) expect(ignore).toContain(allowed);
    // Tracked env files carry only emulator/loopback values, never a real secret.
    for (const file of ['.env.example', '.env.stack', '.env.static']) {
      expect(read(file)).not.toMatch(/https?:\/\/[^\s/]*herokuapp\.com|-----BEGIN [A-Z ]*PRIVATE KEY-----/);
    }
  });
});
