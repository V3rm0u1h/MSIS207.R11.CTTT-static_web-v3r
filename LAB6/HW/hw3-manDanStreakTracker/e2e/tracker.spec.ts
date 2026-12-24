import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { API, emulatorToken, nextFocusFixture, streakValue } from './helpers';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.describe('Man Dan FC tracker', () => {
  test('dashboard: streak, relegation watch and table pass axe (WCAG 2.2 AA) with zero console warnings', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Man Dan FC Streak Tracker' })).toBeVisible();
    await expect(page.getByRole('table', { name: /Standings after matchday \d+/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Relegation watch' })).toContainText('of 20');
    expect(await streakValue(page)).toBeGreaterThan(0);
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('the table scroll region is keyboard reachable and shows a visible focus ring', async ({ page }) => {
    await page.goto('/');
    const region = page.getByRole('region', { name: /League table, scrolls sideways/ });
    await region.focus();
    await expect(region).toBeFocused();
    const outline = await region.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
  });

  test('a published defeat moves the streak and table live, without reloading or refetching', async ({ page, request }) => {
    const leagueRequests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v2/league')) leagueRequests.push(r.url());
    });
    await page.goto('/');
    await expect(page.getByRole('table')).toBeVisible();
    const before = await streakValue(page);
    const requestsBeforeResult = leagueRequests.length; // StrictMode (dev) fetches twice on mount
    const fixture = await nextFocusFixture(request);
    const focusHome = fixture.homeId === 'man-dan';
    const official = await emulatorToken(request, { matchOfficial: true });

    const fan = await emulatorToken(request);
    const denied = await request.post(`${API}/api/v2/matches/${fixture._id}/result`, { headers: { Authorization: `Bearer ${fan}` }, data: { status: 'finished', homeGoals: 0, awayGoals: 1 } });
    expect(denied.status()).toBe(403);

    const res = await request.post(`${API}/api/v2/matches/${fixture._id}/result`, {
      headers: { Authorization: `Bearer ${official}` },
      data: { status: 'finished', homeGoals: focusHome ? 0 : 2, awayGoals: focusHome ? 2 : 0 },
    });
    expect(res.status()).toBe(200);

    await expect(page.getByRole('status').filter({ hasText: `Man Dan FC have lost ${before + 1} matches in a row.` })).toBeVisible();
    await expect(page.getByRole('table', { name: new RegExp(`after matchday ${fixture.matchday}`) })).toBeVisible();
    expect(leagueRequests).toHaveLength(requestsBeforeResult);
  });
});
