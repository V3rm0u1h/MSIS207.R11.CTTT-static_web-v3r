/**
 * "Require bug-reproduction tests before any fix is merged" (Exercise 3.1, Vitest gate).
 *
 * A change set that touches production source must also touch at least one
 * test file. A `fix:` commit must add or change a test, because the test is
 * the proof the bug existed and is now gone.
 */
export interface GateResult {
  ok: boolean;
  reason: string;
  sourceFiles: string[];
  testFiles: string[];
}

const isTest = (f: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(f);
const isSource = (f: string) => /^(src|scripts)\/.+\.[cm]?[jt]sx?$/.test(f) && !isTest(f);

export function evaluateChangeSet(changedFiles: string[], commitSubjects: string[] = []): GateResult {
  const sourceFiles = changedFiles.filter(isSource);
  const testFiles = changedFiles.filter(isTest);
  const hasFix = commitSubjects.some((s) => /^fix(\(.+\))?!?:/i.test(s));
  if ((sourceFiles.length > 0 || hasFix) && testFiles.length === 0) {
    return {
      ok: false,
      reason: hasFix
        ? 'a fix: commit must ship a bug-reproduction test (*.test.ts / *.spec.ts)'
        : 'production source changed without any test change',
      sourceFiles,
      testFiles,
    };
  }
  return { ok: true, reason: sourceFiles.length ? 'source changes come with tests' : 'no production source changed', sourceFiles, testFiles };
}
