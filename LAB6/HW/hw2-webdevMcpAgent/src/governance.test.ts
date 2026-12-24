import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROJECT_ROOT } from './config.js';
import { MAX_STEPS, TOOL_APPROVAL } from './agent/qaAgent.js';
import { TOOL_NAMES } from './server/createServer.js';
import { PATCH_DIR } from './tools/a11yPatch.js';
import { ALLOWED_ORIGIN_HOST } from './http/originGuard.js';
import { BIND_HOST } from './http/createHttpServer.js';

const read = (rel: string) => readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
const agentsMd = read('AGENTS.md');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
/** Code without comments, so rules check code rather than prose. */
const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
/** Regex literals removed too: a rule's own pattern must not count as a violation. */
const codeNoRegex = (file: string) => code(file).replace(/\/(?:\\.|[^/\n])+\/[a-z]*/g, '');
const srcFiles = walk(path.join(PROJECT_ROOT, 'src')).filter((f) => f.endsWith('.ts'));
const appFiles = srcFiles.filter((f) => !f.endsWith('.test.ts') && !f.includes(`${path.sep}test${path.sep}`));
const rel = (f: string) => path.relative(PROJECT_ROOT, f).split(path.sep).join('/');

describe('AGENTS.md matches the running configuration', () => {
  it('states the step budget and approval map that the agent actually uses', () => {
    expect(agentsMd).toContain(`**\`stopWhen: isStepCount(${MAX_STEPS})\`**`);
    const approval = Object.entries(TOOL_APPROVAL).map(([k, v]) => `${k}: '${v}'`).join(', ');
    expect(agentsMd).toContain(`**\`toolApproval: { ${approval} }\`**`);
    expect(read('src/agent/qaAgent.ts')).toMatch(/stopWhen: isStepCount\(MAX_STEPS\)/);
    expect(read('src/agent/qaAgent.ts')).toMatch(/toolApproval: TOOL_APPROVAL/);
  });

  it('lists every tool the server registers, with its permission', () => {
    for (const name of TOOL_NAMES) expect(agentsMd).toContain(`| \`${name}\` |`);
    expect(agentsMd).toMatch(/\| `propose_a11y_patch` \| \*\*mutating\*\* \|/);
    expect(agentsMd).toMatch(/\| `scan_env_secrets` \| \*\*read-only\*\* \|/);
    expect(agentsMd).toMatch(/\| `audit_wcag_route` \| \*\*read-only\*\* \|/);
    expect(agentsMd).toContain(`**\`${PATCH_DIR}/\`**`);
  });

  it('states the transport rules the HTTP server enforces', () => {
    expect(agentsMd).toContain(`bound to **${BIND_HOST}**`);
    expect(agentsMd).toContain(`**\`http://${ALLOWED_ORIGIN_HOST}:<port>\`**`);
    expect(agentsMd).toContain('**stderr**');
    expect(agentsMd).toContain('**2026-07-28**');
  });
});

describe('stdio hygiene: nothing in the server writes to stdout', () => {
  const serverSide = appFiles.filter((f) => /[\\/](server|tools|http)[\\/]/.test(f) || f.endsWith(`${path.sep}stdio.ts`) || f.endsWith(`${path.sep}http.ts`));
  it('scans the server-side files', () => expect(serverSide.length).toBeGreaterThanOrEqual(9));
  it('no console.log/info/debug or process.stdout outside the stdio redirect', () => {
    const offenders = serverSide.filter((f) => {
      const text = code(f);
      const stripped = f.endsWith(`${path.sep}stdio.ts`) ? text.replace(/console\.(log|info|debug) = toStderr;/g, '') : text;
      return /console\.(log|info|debug)\b|process\.stdout/.test(stripped);
    });
    expect(offenders.map(rel)).toEqual([]);
  });
});

describe('Project rules (LAB6/HW/Project_Rule.md)', () => {
  it('Rule 1: no <div> in the fixture app or in any markup this project generates', () => {
    const markup = walk(path.join(PROJECT_ROOT, 'fixtures')).filter((f) => /\.(html|tsx)$/.test(f));
    expect(markup.filter((f) => /<div\b/.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([]);
  });

  it('Rule 2: strict compiler, no any, no suppressed type errors', () => {
    const tsconfig = JSON.parse(read('tsconfig.json')) as { compilerOptions: Record<string, unknown> };
    expect(tsconfig.compilerOptions).toMatchObject({ strict: true, noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true });
    expect(srcFiles.filter((f) => /\bas any\b|:\s*any\b|<any>|@ts-ignore|@ts-expect-error|@ts-nocheck/.test(codeNoRegex(f))).map(rel)).toEqual([]);
  });

  it('Rule 3: no HTML-string sinks in the code', () => {
    const sinks = /\.innerHTML\s*=|dangerouslySetInnerHTML|outerHTML|insertAdjacentHTML|document\.write\(/;
    expect(appFiles.filter((f) => sinks.test(codeNoRegex(f))).map(rel)).toEqual([]);
  });
});
