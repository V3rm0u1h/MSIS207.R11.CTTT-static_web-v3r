import { expect, type Page } from '@playwright/test';

export interface EnvelopeItem {
  type: string;
  payload: Record<string, unknown>;
}

/** Sentry envelope = newline-delimited JSON: envelope header, then (item header, payload) pairs. */
export function parseEnvelope(body: string): EnvelopeItem[] {
  const lines = body.split('\n').filter((l) => l.trim() !== '');
  const items: EnvelopeItem[] = [];
  for (let i = 1; i + 1 < lines.length; i += 2) {
    const header = JSON.parse(lines[i] ?? '{}') as { type: string };
    items.push({ type: header.type, payload: JSON.parse(lines[i + 1] ?? '{}') as Record<string, unknown> });
  }
  return items;
}

/** Intercepts every request to the fictional Sentry ingest host and records the envelope items. */
export async function captureSentry(page: Page): Promise<EnvelopeItem[]> {
  const items: EnvelopeItem[] = [];
  await page.route('https://o0.ingest.example.invalid/**', async (route) => {
    items.push(...parseEnvelope(route.request().postData() ?? ''));
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return items;
}

/** Streamed spans arrive as { version: 2, items: [span…] } under item type "span". */
export function streamedSpans(items: readonly EnvelopeItem[]): Array<{ name: string; attributes: Record<string, { value: unknown }> }> {
  return items
    .filter((i) => i.type === 'span')
    .flatMap((i) => (i.payload.items as Array<{ name: string; attributes: Record<string, { value: unknown }> }> | undefined) ?? []);
}

export async function addResult(page: Page, opts: { ours?: number; theirs?: number; status?: 'Played' | 'Postponed'; venue?: 'Home' | 'Away'; date?: string } = {}) {
  const form = page.getByRole('region', { name: 'Record a Man Dan FC result' });
  if (opts.venue) await form.getByRole('radio', { name: opts.venue }).check();
  await form.getByRole('radio', { name: opts.status ?? 'Played' }).check();
  if (opts.date) await form.getByLabel('Match date').fill(opts.date);
  if ((opts.status ?? 'Played') === 'Played') {
    await form.getByLabel('Man Dan FC goals').fill(String(opts.ours ?? 0));
    await form.getByLabel('Opponent goals').fill(String(opts.theirs ?? 1));
  }
  await form.getByRole('button', { name: 'Add result' }).click();
}

export async function expectStreak(page: Page, n: number) {
  await expect(page.getByTestId('current-streak')).toHaveText(String(n));
}
