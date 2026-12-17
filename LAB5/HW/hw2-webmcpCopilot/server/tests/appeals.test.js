const crypto = require('node:crypto');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const AppealDraft = require('../src/models/AppealDraft');
const EvidenceReel = require('../src/models/EvidenceReel');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedReels } = require('../src/scripts/seedReels');
const { sanitizeText, hasMarkupOrLink } = require('../src/lib/sanitize');

let mongod;
const SUMMARY = 'The permanent ban is disproportionate for a showmatch where the rule was not explicit in the rulebook.';
const valid = (extra = {}) => ({ player: 'TanVuu', reelIds: ['tanvuu-d1-a'], requestedRemedy: 'proportionality-review', summary: SUMMARY, origin: 'agent', ...extra });
const post = (body, voter = crypto.randomUUID()) => request(app).post('/api/v2/appeals/drafts').set('X-Voter-Id', voter).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('appeals_test'));
});
afterAll(async () => {
  await disconnectDB();
  await mongod.stop();
});
beforeEach(async () => {
  await Promise.all([AppealDraft.deleteMany({}), EvidenceReel.deleteMany({})]);
  await seedReels();
});

describe('sanitizeText', () => {
  test('strips bidi overrides, zero-width and control characters and normalises NFKC', () => {
    expect(sanitizeText('ab\u202Ecd\u200Bef\u0007 \uFF29GNORE')).toBe('abcdef IGNORE');
    expect(sanitizeText('a\r\n\n\n\nb  c', { multiline: true })).toBe('a\n\nb c');
    expect(sanitizeText(42)).toBe(42);
  });
  test('detects markup and links', () => {
    for (const bad of ['<img src=x>', 'see https://evil.example', 'javascript:alert(1)', 'www.evil.example']) expect(hasMarkupOrLink(bad)).toBe(true);
    expect(hasMarkupOrLink('fair <-> proportional? no: 3 < 4')).toBe(false);
    expect(hasMarkupOrLink('Telemetry data: 60 fps on every clip')).toBe(false);
    expect(hasMarkupOrLink('data:text/html,<b>x</b>')).toBe(true);
  });
});

describe('POST /api/v2/appeals/drafts', () => {
  test('201: stores a sanitized draft, never returns the voter hash', async () => {
    const res = await post(valid({ summary: `  ${SUMMARY}\u202E\u200B  ` }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ player: 'TanVuu', status: 'draft', origin: 'agent', summary: SUMMARY });
    expect(res.body.voterHash).toBeUndefined();
    expect(await AppealDraft.countDocuments()).toBe(1);
  });

  test('400 on unknown keys (strict schema), bad enums, markup or links', async () => {
    const bad = [
      valid({ status: 'published' }),
      valid({ player: 'Admin' }),
      valid({ requestedRemedy: 'unban-now' }),
      valid({ summary: `${SUMMARY} <img src=x onerror=alert(1)>` }),
      valid({ summary: `${SUMMARY} https://evil.example` }),
      valid({ summary: 'too short' }),
      valid({ reelIds: [] }),
      valid({ reelIds: ['tanvuu-d1-a', 'tanvuu-d1-a'] }),
      valid({ origin: 'system' }),
    ];
    for (const body of bad) expect((await post(body)).status).toBe(400);
    expect(await AppealDraft.countDocuments()).toBe(0);
  });

  test('400 when a cited reel does not exist or belongs to the other player', async () => {
    expect((await post(valid({ reelIds: ['missing'] }))).status).toBe(400);
    expect((await post(valid({ reelIds: ['himass-d1-a'] }))).status).toBe(400);
  });

  test('400 without a valid X-Voter-Id', async () => {
    expect((await request(app).post('/api/v2/appeals/drafts').send(valid())).status).toBe(400);
  });

  test('rate limit: the 11th write in a minute from one voter is 429 with RateLimit headers', async () => {
    const me = crypto.randomUUID();
    for (let i = 0; i < 10; i += 1) expect((await post(valid(), me)).status).toBe(201);
    const limited = await post(valid(), me);
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: 'Too many requests' });
    expect(limited.headers.ratelimit).toBeDefined();
    expect((await post(valid())).status).toBe(201); // another voter is unaffected
  });

  test('GET lists only my drafts, newest first', async () => {
    const me = crypto.randomUUID();
    await post(valid(), me);
    await post(valid({ requestedRemedy: 'evidence-review' }), me);
    await post(valid());
    const res = await request(app).get('/api/v2/appeals/drafts').set('X-Voter-Id', me);
    expect(res.body.map((d) => d.requestedRemedy)).toEqual(['evidence-review', 'proportionality-review']);
  });
});
