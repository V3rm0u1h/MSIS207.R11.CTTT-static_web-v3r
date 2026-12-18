import { describe, expect, it } from 'vitest';
import { evaluateChangeSet } from './regressionGate.js';

describe('bug-reproduction gate', () => {
  it('blocks source changes without a test change', () => {
    const r = evaluateChangeSet(['src/audit-mcp/tools/envLeaks.ts', 'README.md']);
    expect(r).toMatchObject({ ok: false, reason: 'production source changed without any test change' });
  });
  it('blocks a fix: commit without a test even if only docs changed', () => {
    expect(evaluateChangeSet(['README.md'], ['fix(audit): handle CRLF']).ok).toBe(false);
  });
  it('passes when a test ships with the fix', () => {
    const r = evaluateChangeSet(['src/a.ts', 'src/a.test.ts'], ['fix: x']);
    expect(r).toMatchObject({ ok: true, sourceFiles: ['src/a.ts'], testFiles: ['src/a.test.ts'] });
  });
  it('docs-only changes pass', () => {
    expect(evaluateChangeSet(['AGENTS.md', 'README.md'], ['docs: x']).ok).toBe(true);
  });
  it('a test file is never counted as production source', () => {
    expect(evaluateChangeSet(['e2e/feed.spec.ts']).sourceFiles).toEqual([]);
  });
});
