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

  it('accessible buttons (text, aria-label, dynamic label) pass', async () => {
    const report = await auditWcagButtons(fixtures, path.join(fixtures, 'clean'));
    expect(report).toMatchObject({ passed: true, filesScanned: 1, buttonsFound: 3, findings: [] });
  });
});
