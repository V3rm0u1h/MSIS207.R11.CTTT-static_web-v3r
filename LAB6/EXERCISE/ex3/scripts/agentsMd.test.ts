import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkAgentsFiles, findAgentsFiles, governingAgentsFiles, referencedScripts, type AgentsFile } from './agentsMd.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const full = `# AGENTS.md\n## Setup\nnpm ci\n## Commands\nnpm run test\n## Code style\n## Boundaries\n## Pull requests\n`;

describe('AGENTS.md contract', () => {
  it('passes for a complete root file whose scripts exist', () => {
    expect(checkAgentsFiles([{ path: 'AGENTS.md', text: full }], new Set(['test']))).toEqual([]);
  });

  it('reports every missing section and every stale npm script', () => {
    const problems = checkAgentsFiles([{ path: 'AGENTS.md', text: '# A\n## Setup\nnpm run deploy\n' }], new Set(['test']));
    expect(problems.map((p) => p.message)).toEqual([
      'missing required section "Commands"',
      'missing required section "Code style"',
      'missing required section "Boundaries"',
      'missing required section "Pull requests"',
      'references "npm run deploy" but package.json has no such script',
    ]);
  });

  it('requires a root file', () => {
    expect(checkAgentsFiles([{ path: 'src/AGENTS.md', text: '# x' }], new Set())).toEqual([
      { file: 'AGENTS.md', message: 'missing root AGENTS.md' },
    ]);
  });

  it('closest AGENTS.md governs first (monorepo hierarchy)', () => {
    const files: AgentsFile[] = [
      { path: 'AGENTS.md', text: full },
      { path: 'src/audit-mcp/AGENTS.md', text: '# audit-mcp' },
    ];
    expect(governingAgentsFiles(files, 'src/audit-mcp/tools/env.ts')).toEqual(['src/audit-mcp/AGENTS.md', 'AGENTS.md']);
    expect(governingAgentsFiles(files, 'scripts/x.ts')).toEqual(['AGENTS.md']);
  });

  it('extracts npm scripts once each', () => {
    expect(referencedScripts('npm run lint && npm run test; npm run lint')).toEqual(['lint', 'test']);
  });

  it('the real ex3 AGENTS.md files satisfy the contract', async () => {
    const { readFile } = await import('node:fs/promises');
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    const files = await findAgentsFiles(root);
    expect(files[0]?.path).toBe('AGENTS.md');
    expect(checkAgentsFiles(files, new Set(Object.keys(pkg.scripts)))).toEqual([]);
  });
});
