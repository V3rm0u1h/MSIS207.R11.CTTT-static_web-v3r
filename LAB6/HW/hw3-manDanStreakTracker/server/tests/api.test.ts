import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LeagueSchema, MatchSchema } from '../../src/types/match';
import { PostSchema } from '../../src/types/post';
import { Match } from '../models/Match';
import { Post } from '../models/Post';
import { seedSeason } from '../routes/league';
import { bearer, CDN, startMongo, testApp } from './helpers';

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startMongo();
  await mongoose.connection.syncIndexes();
});
afterAll(async () => stop());
beforeEach(async () => {
  await Post.deleteMany({});
  await Match.deleteMany({});
  await seedSeason();
});

const mediaUrl = (uid: string, ext = 'jpeg') => `${CDN}/evidence/${uid}/${Date.now()}.${ext}`;

describe('GET /api/v2/league', () => {
  it('serves the seeded season in a shape the client schema accepts', async () => {
    const res = await request(testApp().app).get('/api/v2/league').expect(200);
    const league = LeagueSchema.parse(res.body);
    expect(league.matches).toHaveLength(380);
    expect(league.focusTeamId).toBe('man-dan');
  });

  it('seeding is idempotent', async () => {
    expect(await seedSeason()).toBe(0);
    expect(await Match.countDocuments()).toBe(380);
  });
});

describe('POST /api/v2/matches/:id/result', () => {
  const id = 'md25-man-dan-riverside-rovers';
  const target = async () => (await Match.findOne({ matchday: 25, $or: [{ homeId: 'man-dan' }, { awayId: 'man-dan' }] }).lean())?._id ?? id;

  it('lets a match official publish a result, bumps rev and broadcasts the delta once', async () => {
    const { app, events } = testApp();
    const matchId = await target();
    const res = await request(app).post(`/api/v2/matches/${matchId}/result`).set(bearer('official-token')).send({ status: 'finished', homeGoals: 0, awayGoals: 2 }).expect(200);
    const match = MatchSchema.parse(res.body);
    expect(match.rev).toBe(1);
    expect(events).toEqual([{ channel: 'matches', event: 'result', data: res.body }]);
  });

  it('401 without a token or with a forged one; 403 for a fan; nothing changes or broadcasts', async () => {
    const { app, events } = testApp();
    const matchId = await target();
    const body = { status: 'finished', homeGoals: 9, awayGoals: 0 };
    await request(app).post(`/api/v2/matches/${matchId}/result`).send(body).expect(401);
    await request(app).post(`/api/v2/matches/${matchId}/result`).set(bearer('forged')).send(body).expect(401);
    await request(app).post(`/api/v2/matches/${matchId}/result`).set(bearer('fan-token')).send(body).expect(403);
    expect((await Match.findById(matchId).lean())?.rev).toBe(0);
    expect(events).toEqual([]);
  });

  it('400 for an inconsistent result (finished without score, postponed with score, unknown keys)', async () => {
    const { app } = testApp();
    const matchId = await target();
    const post = (body: object) => request(app).post(`/api/v2/matches/${matchId}/result`).set(bearer('official-token')).send(body);
    await post({ status: 'finished', homeGoals: null, awayGoals: 1 }).expect(400);
    await post({ status: 'postponed', homeGoals: 1, awayGoals: 0 }).expect(400);
    await post({ status: 'finished', homeGoals: 1, awayGoals: 0, rev: 99 }).expect(400);
    await post({ status: 'finished', homeGoals: -1, awayGoals: 0 }).expect(400);
  });

  it('404 for an unknown match', async () => {
    await request(testApp().app).post('/api/v2/matches/nope/result').set(bearer('official-token')).send({ status: 'finished', homeGoals: 1, awayGoals: 0 }).expect(404);
  });
});

describe('posts', () => {
  it('GET returns the newest 20, each valid against the Sprint 1 PostSchema', async () => {
    await Post.insertMany(
      Array.from({ length: 25 }, (_, i) => ({ authorUid: 'fan1', username: 'Fan', caption: `c${i}`, mediaUrl: `${CDN}/x${i}.png`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)) })),
    );
    const res = await request(testApp().app).get('/api/v2/posts').expect(200);
    expect(res.body).toHaveLength(20);
    const posts = PostSchema.array().parse(res.body);
    expect(posts[0]?.caption).toBe('c24');
  });

  it('the feed query uses the { createdAt: -1 } index (no in-memory sort)', async () => {
    const plan = await Post.find().sort({ createdAt: -1 }).limit(20).explain('queryPlanner');
    const text = JSON.stringify(plan);
    expect(text).toContain('createdAt_-1');
    expect(text).not.toContain('"stage":"SORT"');
  });

  it('POST stores the CDN pointer with the verified uid and username, then broadcasts it', async () => {
    const { app, events } = testApp();
    const url = mediaUrl('fan1');
    const res = await request(app).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: '  Another 0-2. Sack the bus driver.  ', mediaUrl: url }).expect(201);
    const post = PostSchema.parse(res.body);
    expect(post).toMatchObject({ authorUid: 'fan1', username: 'Loyal Fan', caption: 'Another 0-2. Sack the bus driver.', mediaUrl: url });
    expect(events).toEqual([{ channel: 'posts', event: 'inserted', data: res.body }]);
  });

  it('POST rejects spoofed identity fields, foreign upload keys and off-CDN URLs', async () => {
    const { app, events } = testApp();
    const post = (body: object) => request(app).post('/api/v2/posts').set(bearer('fan-token')).send(body);
    await post({ caption: 'x', mediaUrl: mediaUrl('fan1'), authorUid: 'someone-else' }).expect(400);
    await post({ caption: 'x', mediaUrl: mediaUrl('rival9') }).expect(400);
    await post({ caption: 'x', mediaUrl: `https://evil.example/evidence/fan1/${Date.now()}.png` }).expect(400);
    await post({ caption: 'x', mediaUrl: `${CDN}/evidence/fan1/../rival9/${Date.now()}.png` }).expect(400);
    await post({ caption: '', mediaUrl: mediaUrl('fan1') }).expect(400);
    await request(app).post('/api/v2/posts').send({ caption: 'x', mediaUrl: mediaUrl('fan1') }).expect(401);
    expect(await Post.countDocuments()).toBe(0);
    expect(events).toEqual([]);
  });

  it('POST refuses media the storage check does not confirm', async () => {
    const { app } = testApp({ verifyMedia: async () => false });
    await request(app).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: 'x', mediaUrl: mediaUrl('fan1') }).expect(400);
    expect(await Post.countDocuments()).toBe(0);
  });

  it('a failed broadcast does not fail the request (the post is saved)', async () => {
    const errors: string[] = [];
    const { app } = testApp({ broadcaster: { trigger: async () => Promise.reject(new Error('pusher down')) }, log: { info: () => {}, error: (m) => errors.push(m) } });
    await request(app).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: 'x', mediaUrl: mediaUrl('fan1', 'png') }).expect(201);
    expect(await Post.countDocuments()).toBe(1);
    expect(errors.join()).toContain('pusher down');
  });
});

describe('errors', () => {
  it('malformed JSON is a 400, unknown API paths a JSON 404, and no x-powered-by header', async () => {
    const { app } = testApp();
    const bad = await request(app).post('/api/v2/posts').set(bearer('fan-token')).set('Content-Type', 'application/json').send('{"caption":').expect(400);
    expect(bad.body.error).toBe('Invalid JSON body');
    const missing = await request(app).get('/api/nope').expect(404);
    expect(missing.headers['x-powered-by']).toBeUndefined();
  });
});
