import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { auditWcagButtons } from './wcagButtons.js';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures');

describe('audit_wcag_buttons core', () => {
  it('finds every planted defect, in source order, with WCAG references', async () => {
    const report = await auditWcagButtons(fixtures, path.join(fixtures, 'planted'));
    expect(report.passed).toBe(false);
    expect(report.findings.map((f) => `${f.file}:${f.line}:${f.rule}`)).toEqual([
      'planted/public/index.html:7:button-missing-accessible-name',
      'planted/public/index.html:8:button-missing-accessible-name',
      'planted/src/LikeBar.tsx:5:clickable-non-interactive',
      'planted/src/LikeBar.tsx:6:button-missing-accessible-name',
      'planted/src/LikeBar.tsx:9:role-button-not-focusable',
      'planted/src/LikeBar.tsx:10:anchor-without-href-as-button',
    ]);
    expect(report.findings[2]?.wcag).toContain('2.1.1');
  });

  it('regression: <input type="submit"> without value is not flagged (browser default name "Submit")', async () => {
    const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
    const os = await import('node:os');
    const dir = await mkdtemp(path.join(os.tmpdir(), 'lab6-ex3-submit-'));
    try {
      await writeFile(path.join(dir, 'f.html'), '<form><input type="submit"><input type="reset"><input type="button"></form>');
      const report = await auditWcagButtons(dir, dir);
      expect(report.findings.map((f) => `${f.line}:${f.column}:${f.rule}`)).toEqual(['1:48:button-missing-accessible-name']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('accessible buttons (text, aria-label, dynamic label) pass', async () => {
    const report = await auditWcagButtons(fixtures, path.join(fixtures, 'clean'));
    expect(report).toMatchObject({ passed: true, filesScanned: 1, buttonsFound: 3, findings: [] });
  });
});
