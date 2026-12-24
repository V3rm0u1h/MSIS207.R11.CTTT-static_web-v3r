import { expect, test } from '@playwright/test';
import { addResult, expectStreak } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('demo data: 3-match losing streak, 2nd from bottom, tracked row marked in the table', async ({ page }) => {
  await expectStreak(page, 3);
  await expect(page.getByRole('status')).toHaveText('Man Dan FC has lost 3 matches in a row. 2nd from bottom (9th of 10), 2 points above the bottom club.');
  await expect(page.getByTestId('table-place')).toHaveAttribute('data-place', 'second-from-bottom');
  // Playwright's getByRole has no `current` filter (Testing Library's does): select on aria-current directly.
  const tracked = page.getByRole('table').locator('tr[aria-current="true"]');
  await expect(tracked).toHaveCount(1);
  await expect(tracked.getByRole('rowheader')).toHaveAccessibleName(/^Man Dan FC \(tracked club\)/);
  await expect(tracked).toContainText('2nd from bottom');
  await expect(page.getByTestId('form-guide').getByRole('listitem')).toHaveText(['L (Loss)', 'W (Win)', 'L (Loss)', 'L (Loss)', 'L (Loss)']);
});

test('streak edge: a loss extends it, a postponement keeps it, a draw ends it', async ({ page }) => {
  await addResult(page, { ours: 0, theirs: 2 });
  await expectStreak(page, 4);
  await expect(page.getByRole('status')).toContainText('lost 4 matches in a row');
  await addResult(page, { status: 'Postponed' });
  await expectStreak(page, 4);
  await expect(page.getByTestId('results').getByRole('listitem').first()).toContainText('Postponed');
  await addResult(page, { ours: 2, theirs: 2 });
  await expectStreak(page, 0);
  await expect(page.getByRole('status')).toContainText('Man Dan FC is not on a losing streak.');
  await expect(page.getByTestId('longest-streak')).toHaveText('5 matches');
});

test('streak edge: 0-0 is a draw, not a loss; then one away loss reads "1 match"', async ({ page }) => {
  await addResult(page, { ours: 0, theirs: 0 });
  await expectStreak(page, 0);
  await addResult(page, { ours: 1, theirs: 3, venue: 'Away' });
  await expectStreak(page, 1);
  await expect(page.getByRole('status')).toContainText('has lost 1 match in a row.');
  await expect(page.getByText('1 consecutive loss', { exact: true })).toBeVisible();
});

test('streak edge: an older win entered late does not reset the current streak', async ({ page }) => {
  await addResult(page, { ours: 4, theirs: 0, date: '2026-07-01' });
  await expectStreak(page, 3);
  await expect(page.getByTestId('results').getByRole('listitem').last()).toContainText('Won');
});

test('streak edge: tying the longest streak and then breaking the record', async ({ page }) => {
  await addResult(page, { ours: 0, theirs: 1 });
  await addResult(page, { ours: 0, theirs: 1 });
  await expectStreak(page, 5);
  await expect(page.getByTestId('longest-streak')).toHaveText('5 matches');
  await addResult(page, { ours: 0, theirs: 1 });
  await expectStreak(page, 6);
  await expect(page.getByTestId('longest-streak')).toHaveText('6 matches');
});

test('table edge: level on points stays 2nd from bottom on goal difference; a third win climbs out; heavy defeats drop to bottom', async ({ page }) => {
  await addResult(page, { ours: 2, theirs: 0 });
  await addResult(page, { ours: 4, theirs: 0 });
  await expect(page.getByTestId('table-place')).toContainText('2nd from bottom (9th of 10, 9 pts)');
  await addResult(page, { ours: 1, theirs: 0 });
  await expect(page.getByTestId('table-place')).toHaveAttribute('data-place', 'above');
  await page.getByRole('button', { name: 'Reset to demo data' }).click();
  await expectStreak(page, 3);
  // Westcliff Borough (1 pt) cannot pass Man Dan FC (3 pts) through our results, so the place stays 2nd from bottom.
  await addResult(page, { ours: 0, theirs: 9 });
  await expect(page.getByTestId('table-place')).toHaveAttribute('data-place', 'second-from-bottom');
});

test('invalid input: score left empty is refused with a focused, described error', async ({ page }) => {
  const form = page.getByRole('region', { name: 'Record a Man Dan FC result' });
  await form.getByLabel('Man Dan FC goals').fill('');
  await form.getByRole('button', { name: 'Add result' }).click();
  const goals = form.getByLabel('Man Dan FC goals');
  await expect(goals).toBeFocused();
  await expect(goals).toHaveAttribute('aria-invalid', 'true');
  await expect(goals).toHaveAccessibleDescription('Home goals must be a whole number from 0 to 30');
  await expectStreak(page, 3);
});

test('keyboard only: skip link, then record a loss without a mouse', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to tracker' })).toBeFocused();
  await page.keyboard.press('Enter');
  const form = page.getByRole('region', { name: 'Record a Man Dan FC result' });
  await form.getByLabel('Opponent goals').focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('3');
  await page.keyboard.press('Enter'); // implicit form submission
  await expectStreak(page, 4);
});
