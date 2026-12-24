import type { APIRequestContext, Page } from '@playwright/test';
import { z } from 'zod';
import { LeagueSchema, type Match } from '../src/types/match';

export const EMULATOR = 'http://127.0.0.1:9241';
export const API = 'http://127.0.0.1:4241';
export const SENTRY = 'http://127.0.0.1:8241';
export const STORE = 'http://127.0.0.1:7241';
const PROJECT = 'demo-lab6-hw3';
const IDENTITY = `${EMULATOR}/identitytoolkit.googleapis.com/v1`;

const TokenBody = z.object({ idToken: z.string(), localId: z.string() });

/** Creates an emulator account with custom claims and returns an ID token that carries them. */
export async function emulatorToken(request: APIRequestContext, claims: Record<string, unknown> = {}): Promise<string> {
  const email = `e2e-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.test`;
  const password = 'correct-horse-battery';
  const created = TokenBody.parse(await (await request.post(`${IDENTITY}/accounts:signUp?key=demo-api-key`, { data: { email, password, returnSecureToken: true } })).json());
  if (Object.keys(claims).length > 0) {
    // The emulator accepts the special "owner" bearer for admin operations.
    await request.post(`${IDENTITY}/projects/${PROJECT}/accounts:update`, {
      headers: { Authorization: 'Bearer owner' },
      data: { localId: created.localId, customAttributes: JSON.stringify(claims) },
    });
  }
  const signedIn = TokenBody.parse(await (await request.post(`${IDENTITY}/accounts:signInWithPassword?key=demo-api-key`, { data: { email, password, returnSecureToken: true } })).json());
  return signedIn.idToken;
}

export async function nextFocusFixture(request: APIRequestContext): Promise<Match> {
  const league = LeagueSchema.parse(await (await request.get(`${API}/api/v2/league`)).json());
  const next = league.matches.find((m) => m.status === 'scheduled' && (m.homeId === league.focusTeamId || m.awayId === league.focusTeamId));
  if (!next) throw new Error('no scheduled Man Dan fixture left; restart the API stack');
  return next;
}

export async function streakValue(page: Page): Promise<number> {
  return Number(await page.getByRole('region', { name: 'Consecutive losing streak' }).locator('data').getAttribute('value'));
}

/** A valid 1x1 PNG, padded to `bytes` with a trailing chunk-free tail (still sniffs as PNG). */
export function pngBytes(bytes = 4096): Buffer {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  return Buffer.concat([png, Buffer.alloc(Math.max(0, bytes - png.length))]);
}

export interface SentrySpan {
  name?: string;
  attributes?: Record<string, { value: unknown } | undefined>;
}
const EnvelopeList = z.array(z.object({ items: z.array(z.object({ header: z.object({ type: z.string() }).loose(), payload: z.unknown() })) }));

/** Every streamed span the browser SDK sent to the local ingest, plus the raw JSON (for leak checks). */
export async function sentrySpans(request: APIRequestContext): Promise<{ spans: SentrySpan[]; raw: string }> {
  const raw = await (await request.get(`${SENTRY}/_envelopes`)).text();
  const spans: SentrySpan[] = [];
  for (const envelope of EnvelopeList.parse(JSON.parse(raw))) {
    for (const item of envelope.items) {
      const payload = item.payload as { items?: SentrySpan[] } | null;
      if (item.header.type === 'span' && Array.isArray(payload?.items)) spans.push(...payload.items);
    }
  }
  return { spans, raw };
}

export const attr = (span: SentrySpan | undefined, key: string): unknown => span?.attributes?.[key]?.value;
