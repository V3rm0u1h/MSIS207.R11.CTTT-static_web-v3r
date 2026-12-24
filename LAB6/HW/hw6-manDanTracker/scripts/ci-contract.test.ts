/**
 * HW6 slide contract for .github/workflows (repo root): "Full-Stack CI Quality Pipeline",
 * on [push, pull_request], job quality-gate on ubuntu-latest, running
 * npm ci → typecheck → lint → test → playwright install --with-deps → playwright test,
 * plus the Lighthouse accessibility gate.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW = path.resolve(import.meta.dirname, '../../../../.github/workflows/lab6-hw6-ci.yml');
const yml = readFileSync(WORKFLOW, 'utf8');
const runs = [...yml.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map((m) => (m[1] ?? '').trim());

describe('CI workflow matches the HW6 contract', () => {
  it('is the "Full-Stack CI Quality Pipeline" on push and pull_request, scoped to this project', () => {
    expect(yml).toMatch(/^name: Full-Stack CI Quality Pipeline$/m);
    expect(yml).toMatch(/^on:\n {2}push:[\s\S]+^ {2}pull_request:/m);
    expect(yml.match(/- 'LAB6\/HW\/hw6-manDanTracker\/\*\*'/g)).toHaveLength(2);
    expect(yml).toMatch(/working-directory: LAB6\/HW\/hw6-manDanTracker/);
  });

  it('has the quality-gate job on ubuntu-latest with checkout, setup-node (npm cache) and read-only permissions', () => {
    expect(yml).toMatch(/^ {2}quality-gate:\n {4}runs-on: ubuntu-latest$/m);
    expect(yml).toMatch(/uses: actions\/checkout@v\d+/);
    expect(yml).toMatch(/uses: actions\/setup-node@v\d+\n\s+with:\n\s+#.*\n\s+node-version: 22\n\s+cache: npm/);
    expect(yml).toMatch(/^permissions:\n {2}contents: read$/m);
  });

  it('runs the gates in contract order: install → typecheck → lint → Vitest → Playwright → Lighthouse', () => {
    expect(runs).toEqual(['npm ci', 'npm run typecheck', 'npm run lint', 'npm run test', 'npx playwright install --with-deps chromium', 'npx playwright test', 'npm run build', 'npm run lighthouse']);
  });

  it('every npm script the workflow calls exists', () => {
    const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8')) as { scripts: Record<string, string> };
    for (const r of runs.filter((x) => x.startsWith('npm run '))) expect(pkg.scripts).toHaveProperty(r.slice('npm run '.length));
  });
});
