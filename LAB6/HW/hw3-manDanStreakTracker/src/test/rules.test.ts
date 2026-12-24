import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Code without comments and regex literals, so rules check code, not prose. */
export function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
}

const isTest = (f: string) => /\.test\.tsx?$/.test(f) || f.includes(`${sep}test${sep}`) || f.includes(`${sep}tests${sep}`);
const clientFiles = walk(join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f) && !isTest(f));
const serverFiles = walk(join(ROOT, 'server')).filter((f) => /\.ts$/.test(f) && !isTest(f));
const client = clientFiles.map((f) => ({ file: relative(ROOT, f), text: code(f) }));
const toolFiles = ['mcp-audit-server', 'agent', 'scripts'].flatMap((d) => walk(join(ROOT, d))).filter((f) => /\.ts$/.test(f) && !isTest(f) && !f.endsWith('testkit.ts'));
const all = [...client, ...[...serverFiles, ...toolFiles].map((f) => ({ file: relative(ROOT, f), text: code(f) }))];
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const offenders = (list: typeof all, pattern: RegExp) => list.filter((s) => pattern.test(s.text)).map((s) => s.file);

describe('Project rules (LAB6/HW/Project_Rule.md)', () => {
  it('Rule 1: zero div-soup in components and the HTML shell', () => {
    expect(offenders(client, /<div\b/)).toEqual([]);
    expect(html).not.toMatch(/<div\b/);
  });

  it('Rule 2: strict typeguards (strict compiler, no any, no suppressions, Zod at the boundaries)', () => {
    const tsconfig = readFileSync(join(ROOT, 'tsconfig.json'), 'utf8');
    for (const flag of ['strict', 'noUncheckedIndexedAccess', 'exactOptionalPropertyTypes']) expect(tsconfig).toMatch(new RegExp(`"${flag}":\\s*true`));
    expect(offenders(all, /\bas any\b|:\s*any\b|<any>|@ts-ignore|@ts-expect-error|@ts-nocheck/)).toEqual([]);
    for (const hook of ['useSocialFeed.ts', 'useMatchFeed.ts']) expect(code(join(ROOT, 'src', 'hooks', hook))).toMatch(/Schema\.safeParse\(/);
    expect(code(join(ROOT, 'src', 'lib', 'api.ts'))).toMatch(/LeagueSchema\.parse/);
  });

  it('Rule 3: no innerHTML / dangerouslySetInnerHTML', () => {
    // Regex literals (a guard's own pattern) and prose strings (a tool description) are not sinks;
    // a quoted property name such as el['innerHTML'] has no spaces, so it is still caught.
    const sinkCode = all.map((f) => ({ ...f, text: f.text.replace(/\/(?:\\.|[^/\n*])(?:\\.|[^/\n])*\/[dgimsuy]*/g, '').replace(/'[^'\n]* [^'\n]*'/g, "''") }));
    expect(offenders(sinkCode, /innerHTML|dangerouslySetInnerHTML|outerHTML|insertAdjacentHTML|document\.write/)).toEqual([]);
  });

  it('Rule 4: one-way mounting (single createRoot, no imperative DOM insertion, keyed lists)', () => {
    expect(offenders(client, /createRoot\(/)).toEqual([join('src', 'main.tsx')]);
    expect(offenders(client, /\b(appendChild|insertBefore|replaceChildren|replaceWith|insertAdjacentElement)\(|document\.createElement\(|createPortal/)).toEqual([]);
    for (const { file, text } of client.filter((s) => s.file.endsWith('.tsx'))) {
      for (const m of text.matchAll(/\.map\(\(([^)]*)\)\s*=>\s*\(?\s*<([A-Za-z]+)([^>]*)>/g)) {
        expect(m[3], `${file}: <${m[2]}> in .map without key`).toMatch(/\bkey=/);
      }
    }
  });
});

describe('MCP server and agent are inside the rule scan', () => {
  it('covers the audit server, the agent and the scripts', () => {
    for (const f of ['mcp-audit-server/src/server.ts', 'mcp-audit-server/src/index.ts', 'agent/qaAgent.ts', 'agent/mcpTools.ts', 'scripts/lighthouse.ts']) {
      expect(all.map((s) => s.file.split(sep).join('/'))).toContain(f);
    }
  });

  it('stdout belongs to JSON-RPC: no process.stdout in the MCP server', () => {
    expect(offenders(all.filter((s) => s.file.startsWith('mcp-audit-server')), /process\.stdout/)).toEqual([]);
  });
});

describe('Sprint 1 contract', () => {
  it('main.tsx mounts with React 19 createRoot in StrictMode and fails loudly without #root', () => {
    const main = code(join(ROOT, 'src', 'main.tsx'));
    expect(main).toMatch(/import \{ createRoot \} from 'react-dom\/client'/);
    expect(main).toMatch(/if \(!container\) throw new Error\('Root container missing'\)/);
    expect(main).toMatch(/<StrictMode>/);
    expect(offenders(all, /ReactDOM\.(render|hydrate)\b|from ['"]react-dom['"]/)).toEqual([]);
  });

  it('the feed hook never refetches from a Pusher handler and cleans up', () => {
    const hook = code(join(ROOT, 'src', 'hooks', 'useSocialFeed.ts'));
    expect(hook).not.toMatch(/fetch\(|fetchPosts/);
    expect(hook).toMatch(/channel\.unbind_all\(\)/);
    expect(hook).toMatch(/unsubscribe\('posts'\)/);
  });

  it('app code has no console.log and no clickable non-button elements', () => {
    // The MCP stdio entry re-points console.log at stderr; that assignment is the only allowed mention.
    expect(offenders(all.map((s) => ({ ...s, text: s.text.replace(/console\.(log|info|debug) = toStderr;/g, '') })), /console\.log/)).toEqual([]);
    expect(offenders(client, /<(?:div|span|li|p|article|section|tr|td)\b[^>]*\bonClick=/)).toEqual([]);
  });
});
