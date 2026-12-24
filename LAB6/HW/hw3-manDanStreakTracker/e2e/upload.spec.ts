import { expect, test, type Page } from '@playwright/test';
import { pngBytes, STORE } from './helpers';

async function registerFan(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account instead' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase().replace(/\W/g, '')}-${Date.now()}@example.test`);
  await page.getByLabel('Password').fill('correct-horse-battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(`Signed in as ${name}`)).toBeVisible();
}

test.describe('Sprint 2 signed direct upload', () => {
  test('fan posts a reaction: bytes go straight to storage, the API stores the CDN pointer, other viewers get it live', async ({ page, browser }) => {
    const viewer = await (await browser.newContext()).newPage();
    await viewer.goto('/');
    await expect(viewer.getByRole('table')).toBeVisible();

    const puts: Array<{ url: string; headers: Record<string, string> }> = [];
    const apiBodies: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().startsWith(STORE)) puts.push({ url: r.url(), headers: r.headers() });
      if (r.url().includes('/api/')) apiBodies.push(r.postData() ?? '');
    });

    await registerFan(page, 'Loyal Fan');
    const caption = `Another defeat ${Date.now()}`;
    const png = pngBytes(64 * 1024);
    await page.getByLabel('Upload Verified Evidence').setInputFiles({ name: 'reaction.png', mimeType: 'image/png', buffer: png });
    await page.getByLabel('Your reaction').fill(caption);
    await page.getByRole('button', { name: 'Post reaction' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Reaction posted.' })).toBeVisible();

    const card = page.getByRole('article').filter({ hasText: caption });
    await expect(card).toBeVisible();
    await expect(card.getByRole('img')).toHaveJSProperty('complete', true);
    await expect(viewer.getByRole('article').filter({ hasText: caption })).toBeVisible();

    expect(puts).toHaveLength(1);
    expect(puts[0]?.headers['authorization']).toBeUndefined();
    expect(puts[0]?.headers['content-type']).toBe('image/png');
    expect(puts[0]?.url).toMatch(/X-Amz-Signature=/);
    // The CDN serves exactly the uploaded bytes at the stored pointer.
    const src = await card.getByRole('img').getAttribute('src');
    expect(src).toMatch(new RegExp(`^${STORE}/evidence-cdn/evidence/[^/]+/\\d{13}\\.png$`));
    const served = await page.request.get(src ?? '');
    expect((await served.body()).length).toBe(png.length);
    expect(served.headers()['content-type']).toBe('image/png');
    // The API only ever saw JSON metadata: the sign request carries the size, never the bytes.
    expect(Math.max(...apiBodies.map((b) => b.length))).toBeLessThan(2048);
    expect(apiBodies.some((b) => b.includes(`"size":${png.length}`))).toBe(true);
  });

  test('an oversized or non-image file is refused in the browser before any signature is requested', async ({ page }) => {
    const signs: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v2/media/sign')) signs.push(r.url());
    });
    await registerFan(page, 'Careful Fan');
    const input = page.getByLabel('Upload Verified Evidence');
    await input.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: pngBytes(5 * 1024 * 1024 + 1) });
    await expect(page.getByRole('alert')).toHaveText('File exceeds 5MB limit.');
    await input.setInputFiles({ name: 'anim.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
    await expect(page.getByRole('alert')).toContainText('JPEG, PNG or WebP');
    await expect(page.getByRole('button', { name: 'Post reaction' })).toBeDisabled();
    expect(signs).toEqual([]);
  });
});
