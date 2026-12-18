import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { renderFeedAuditReport } from '../src/feed-audit/report.js';
import { runFeedAudit } from '../src/feed-audit/runFeedAudit.js';
import { auditSnapshot } from '../src/feed-audit/snapshotAudit.js';

const here = import.meta.dirname;

test('Sprint 1 Social Feed: Playwright MCP snapshot audit passes in every state', async () => {
  const browser = process.env.AUDIT_BROWSER === 'chrome' ? 'chrome' : 'msedge';
  const result = await runFeedAudit({ browser });
  await mkdir(path.join(here, '..', 'reports'), { recursive: true });
  await writeFile(path.join(here, '..', 'reports', 'sprint1-feed-audit.md'), renderFeedAuditReport(result), 'utf8');

  expect(result.states.map((s) => s.state)).toEqual([
    '1. signed out: feed + stories',
    '2. sign-in dialog open',
    '3. signed in: upload form + reactions',
  ]);
  for (const s of result.states) expect(s.findings, s.state).toEqual([]);
  expect(result.states[1]?.roles.dialog).toBe(1);
  expect(result.states[2]?.roles.form).toBe(1);
  expect(result.console).toEqual({ errors: 0, warnings: 0 });
  expect(result.envLeaks.passed).toBe(true);
  expect(result.wcag.passed).toBe(true);
  expect(result.passed).toBe(true);
});

test('negative control: the same snapshot audit fails on the planted-defect page', async ({ page }) => {
  // mode: 'ai' is the format Playwright MCP's browser_snapshot returns (refs + generic nodes).
  const html = await readFile(path.join(here, '..', 'fixtures', 'planted', 'public', 'index.html'), 'utf8');
  await page.setContent(
    html.replace('</main>', '<div class="like" onclick="void 0">Like</div><h3>Skipped level</h3></main>'),
  );
  const findings = auditSnapshot(await page.locator('body').ariaSnapshot({ mode: 'ai' }), { requireLandmarks: ['main'] });
  // Icon-only <button> (img alt="") and <input type="button"> without value have no name.
  // (<input type="submit"> would be fine live: browsers name it "Submit".)
  expect(findings.map((f) => `${f.rule} ${f.node}`)).toEqual([
    'interactive-without-name button',
    'interactive-without-name button',
    'possible-clickable-generic generic: Like',
    'heading-level-skip heading "Skipped level"',
  ]);
});
