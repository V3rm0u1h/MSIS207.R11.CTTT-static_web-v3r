import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addResult } from './helpers';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('no WCAG 2.2 AA violations on load', async ({ page }) => {
  await page.goto('/');
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('no WCAG 2.2 AA violations with a validation error showing', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Opponent goals').fill('');
  await page.getByRole('button', { name: 'Add result' }).click();
  await expect(page.getByLabel('Opponent goals')).toHaveAttribute('aria-invalid', 'true');
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);
});

test('Project rule 1: the rendered page contains no <div>', async ({ page }) => {
  await page.goto('/');
  await addResult(page, { ours: 1, theirs: 1 });
  await expect(page.locator('div')).toHaveCount(0);
});
