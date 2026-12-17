const crypto = require('node:crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const EvidenceReel = require('../src/models/EvidenceReel');
const AppealSignature = require('../src/models/AppealSignature');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedReels } = require('../src/scripts/seedReels');
const evidenceReels = require('../src/data/evidenceReels');

let mongod;
const voter = () => crypto.randomUUID();
const endorse = (id, voterId) => {
  const req = request(app).patch(`/api/v2/reels/${id}/endorse`);
  return voterId === undefined ? req : req.set('X-Voter-Id', voterId);
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('telemetry_reels_test'));
});

afterAll(async () => {
  await disconnectDB();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([EvidenceReel.deleteMany({}), AppealSignature.deleteMany({})]);
  await seedReels();
});

describe('EvidenceReel schema (slide 25 contract)', () => {
  test('numeric telemetry fields are typed, required and bounded', () => {
    const { paths } = EvidenceReel.schema;
    expect(paths.endorsements.instance).toBe('Number');
    expect(paths.endorsements.defaultValue).toBe(0);
    expect(paths.endorsements.options.min).toBe(0);
    expect(paths.fps.instance).toBe('Number');
    expect(paths.fps.isRequired).toBe(true);
    expect(paths.fps.defaultValue).toBe(60);
    expect(paths.verticalRecoilDeg.isRequired).toBe(true);
    expect(paths.syncOffsetMs.isRequired).toBe(true);
  });

  test('has timestamps and the { createdAt: -1, endorsements: -1 } sort index', async () => {
    const reel = await EvidenceReel.findById('himass-d1-a');
    expect(reel.createdAt).toBeInstanceOf(Date);
    const indexes = EvidenceReel.schema.indexes().map(([fields]) => fields);
    expect(indexes).toContainEqual({ createdAt: -1, endorsements: -1 });
  });

  test('rejects a missing recoil value, an unknown player tag and a non-http videoUrl', async () => {
    const base = { _id: 'x1', title: 'X', recordedAt: '2026-09-17T09:00:00Z', videoUrl: 'https://example.com/a.mp4', playerTag: 'Himass', stage: 'asia-stars-day-1', verticalRecoilDeg: 1, syncOffsetMs: 0 };
    await expect(EvidenceReel.create({ ...base, verticalRecoilDeg: undefined })).rejects.toThrow(mongoose.Error.ValidationError);
    await expect(EvidenceReel.create({ ...base, _id: 'x2', playerTag: 'Someone' })).rejects.toThrow(mongoose.Error.ValidationError);
    await expect(EvidenceReel.create({ ...base, _id: 'x3', videoUrl: 'javascript:alert(1)' })).rejects.toThrow(mongoose.Error.ValidationError);
  });

  test('seeding is idempotent and keeps existing counts', async () => {
    await EvidenceReel.updateOne({ _id: 'himass-d1-a' }, { $inc: { endorsements: 5 } });
    await seedReels();
    expect(await EvidenceReel.countDocuments()).toBe(evidenceReels.length);
    expect((await EvidenceReel.findById('himass-d1-a')).endorsements).toBe(5);
  });
});

describe('AppealSignature model', () => {
  test('declares a compound unique index on { reelId, voterHash }', async () => {
    const indexes = await AppealSignature.collection.indexes();
    const compound = indexes.find((ix) => ix.name === 'reelId_voterHash_unique');
    expect(compound).toMatchObject({ key: { reelId: 1, voterHash: 1 }, unique: true });
  });

  test('connectDB resolves only once the unique index really exists (no startup race)', async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
    await connectDB(mongod.getUri('telemetry_reels_test'));
    // Checked immediately: a background autoIndex build would not be done yet.
    const names = (await AppealSignature.collection.indexes()).map((ix) => ix.name);
    expect(names).toContain('reelId_voterHash_unique');
    await seedReels();
  });

  test('a second identical signature fails with E11000', async () => {
    const doc = { reelId: 'himass-d1-a', voterHash: 'a'.repeat(64) };
    await AppealSignature.create(doc);
    await expect(AppealSignature.create(doc)).rejects.toMatchObject({ code: 11000 });
    // Same voter on another reel, or another voter on the same reel, is fine.
    await AppealSignature.create({ ...doc, reelId: 'tanvuu-d1-a' });
    await AppealSignature.create({ ...doc, voterHash: 'b'.repeat(64) });
  });
});

describe('GET /api/v2/reels', () => {
  test('lists every reel with clip_id, telemetry and count', async () => {
    const res = await request(app).get('/api/v2/reels');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(evidenceReels.length);
    expect(res.body[0]).toMatchObject({ clip_id: res.body[0]._id, fps: expect.any(Number), verticalRecoilDeg: expect.any(Number), syncOffsetMs: expect.any(Number), signed: false });
  });

  test('filters by player and stage together', async () => {
    const res = await request(app).get('/api/v2/reels').query({ player: 'TanVuu', stage: 'asia-stars-day-1' });
    expect(res.status).toBe(200);
    expect(res.body.map((r) => r._id)).toEqual(['tanvuu-d1-a', 'tanvuu-d1-b']);
  });

  test('rejects unknown or repeated filter values with 400', async () => {
    expect((await request(app).get('/api/v2/reels?player=Admin')).status).toBe(400);
    expect((await request(app).get('/api/v2/reels?stage=finals')).status).toBe(400);
    expect((await request(app).get('/api/v2/reels?player=Himass&player=TanVuu')).status).toBe(400);
  });

  test('reports signed: true only for the reels this voter signed', async () => {
    const me = voter();
    await endorse('himass-d1-b', me);
    const mine = await request(app).get('/api/v2/reels').set('X-Voter-Id', me);
    expect(mine.body.filter((r) => r.signed).map((r) => r._id)).toEqual(['himass-d1-b']);
    const other = await request(app).get('/api/v2/reels').set('X-Voter-Id', voter());
    expect(other.body.some((r) => r.signed)).toBe(false);
  });
});

describe('PATCH /api/v2/reels/:id/endorse (idempotent)', () => {
  test('first signature: 200, atomic +1, signature stored as a hash only', async () => {
    const me = voter();
    const res = await endorse('himass-d1-a', me);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ _id: 'himass-d1-a', endorsements: 1, signed: true });
    const [sig] = await AppealSignature.find({ reelId: 'himass-d1-a' });
    expect(sig.voterHash).toMatch(/^[0-9a-f]{64}$/);
    expect(sig.voterHash).not.toContain(me.replaceAll('-', ''));
  });

  test('repeat from the same voter: 409 DUPLICATE_SIGNATURE and the count does not move', async () => {
    const me = voter();
    await endorse('himass-d1-a', me);
    const again = await endorse('himass-d1-a', me);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ error: 'Already endorsed', code: 'DUPLICATE_SIGNATURE', reel: { endorsements: 1, signed: true } });
    expect((await EvidenceReel.findById('himass-d1-a')).endorsements).toBe(1);
  });

  test('the voter id is case-insensitive, so changing letter case is not a new vote', async () => {
    const me = voter();
    await endorse('himass-d1-a', me);
    expect((await endorse('himass-d1-a', me.toUpperCase())).status).toBe(409);
  });

  test('uses findByIdAndUpdate with $inc and { new, runValidators }', async () => {
    const spy = jest.spyOn(EvidenceReel, 'findByIdAndUpdate');
    await endorse('tanvuu-d1-a', voter());
    expect(spy).toHaveBeenCalledWith('tanvuu-d1-a', { $inc: { endorsements: 1 } }, { new: true, runValidators: true });
    spy.mockRestore();
  });

  test('missing or malformed X-Voter-Id: 400, nothing written', async () => {
    expect((await endorse('himass-d1-a')).status).toBe(400);
    expect((await endorse('himass-d1-a', 'not-a-uuid')).status).toBe(400);
    expect(await AppealSignature.countDocuments()).toBe(0);
    expect((await EvidenceReel.findById('himass-d1-a')).endorsements).toBe(0);
  });

  test('unknown reel: 404 and no orphan signature', async () => {
    const res = await endorse('missing-reel', voter());
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Reel not found' });
    expect(await AppealSignature.countDocuments()).toBe(0);
  });

  test('invalid reel id: 400', async () => {
    expect((await endorse('bad%20id', voter())).status).toBe(400);
  });

  test('a failed $inc removes its signature, so the voter can retry', async () => {
    const me = voter();
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const spy = jest.spyOn(EvidenceReel, 'findByIdAndUpdate').mockRejectedValueOnce(new Error('db down'));
    const res = await endorse('himass-d1-a', me);
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal Server Error');
    expect(await AppealSignature.countDocuments()).toBe(0);
    spy.mockRestore();
    quiet.mockRestore();
    expect((await endorse('himass-d1-a', me)).status).toBe(200);
  });

  test('50 concurrent PATCHes from ONE voter: exactly one 200, 49 × 409, count = 1', async () => {
    const me = voter();
    const responses = await Promise.all(Array.from({ length: 50 }, () => endorse('tanvuu-d2-a', me)));
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(49);
    expect((await EvidenceReel.findById('tanvuu-d2-a')).endorsements).toBe(1);
    expect(await AppealSignature.countDocuments({ reelId: 'tanvuu-d2-a' })).toBe(1);
  });

  test('100 concurrent PATCHes from 100 voters: every one counted, no lost updates', async () => {
    const N = 100;
    const responses = await Promise.all(Array.from({ length: N }, () => endorse('himass-d2-a', voter())));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    const counts = responses.map((r) => r.body.endorsements).sort((a, b) => a - b);
    expect(counts).toEqual(Array.from({ length: N }, (_, i) => i + 1));
    expect((await EvidenceReel.findById('himass-d2-a')).endorsements).toBe(N);
    expect(await AppealSignature.countDocuments({ reelId: 'himass-d2-a' })).toBe(N);
    expect((await EvidenceReel.findById('himass-d1-a')).endorsements).toBe(0);
  });
});

describe('GET /api/v2/case (esports case verification)', () => {
  test('returns the sourced ban timeline with the 23 Sep 2026 ruling', async () => {
    const res = await request(app).get('/api/v2/case');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ event: 'PUBG Asia Stars 2026', banDate: '2026-09-23' });
    const ruling = res.body.timeline.find((e) => e.id === 'ruling');
    expect(ruling.date).toBe('2026-09-23');
    expect(res.body.timeline.every((e) => e.sources.length > 0 && e.sources.every((s) => s.url.startsWith('https://')))).toBe(true);
    const dates = res.body.timeline.map((e) => e.date);
    expect([...dates].sort()).toEqual(dates);
  });

  test('taxonomy lists the filter vocabularies', async () => {
    const res = await request(app).get('/api/v2/taxonomy');
    expect(res.body.players).toEqual(['Himass', 'TanVuu']);
    expect(res.body.stages[0]).toEqual({ id: 'asia-stars-day-1', label: 'Asia Stars 2026 · Day 1' });
  });
});

describe('assertCaseFile (Rule 2)', () => {
  const { assertCaseFile } = require('../src/lib/assertCaseFile');
  const good = require('../src/data/caseTimeline');

  test('throws TypeError on unsourced, unordered or non-https entries', () => {
    const clone = () => structuredClone(good);
    const noSource = clone(); noSource.timeline[0].sources = [];
    const unordered = clone(); unordered.timeline.reverse();
    const http = clone(); http.timeline[0].sources[0].url = 'http://example.com';
    for (const bad of [null, noSource, unordered, http]) {
      expect(() => assertCaseFile(bad)).toThrow(TypeError);
    }
    expect(assertCaseFile(clone())).toBeTruthy();
  });
});
