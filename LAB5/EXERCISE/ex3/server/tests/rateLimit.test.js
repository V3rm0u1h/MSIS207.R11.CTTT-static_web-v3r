const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const mockUsers = { 'tok-a': { uid: 'uid-a', name: 'A' }, 'tok-b': { uid: 'uid-b', name: 'B' } };
jest.mock('../src/config/firebaseAdmin', () => ({
  getAdminAuth: () => ({
    verifyIdToken: async (t) => {
      if (mockUsers[t]) return mockUsers[t];
      throw new Error('bad');
    },
  }),
}));

delete process.env.RATE_LIMIT_DISABLED;
const app = require('../src/app');
const Reel = require('../src/models/Reel');
const { RATE_LIMITS } = require('../src/middleware/rateLimit');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedReels } = require('../src/scripts/seedReels');

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('ratelimit_test'));
  await seedReels();
});
afterAll(async () => {
  await disconnectDB();
  await mongod.stop();
});
afterEach(() => {
  delete process.env.RATE_LIMIT_DISABLED;
  process.env.NODE_ENV = 'test';
});

const post = (token, text = 'hi') =>
  request(app).post('/api/v2/rooms/general/messages').set('Authorization', `Bearer ${token}`).send({ text });

describe('rate limits', () => {
  test('messages: the 11th post in a minute from one user is 429; another user is unaffected', async () => {
    for (let i = 0; i < RATE_LIMITS.messagesPerMinute; i++) {
      const res = await post('tok-a', `m${i}`);
      expect(res.status).toBe(201);
    }
    const blocked = await post('tok-a', 'one too many');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'Too many requests' });
    expect(blocked.headers['ratelimit-limit']).toBe(String(RATE_LIMITS.messagesPerMinute));
    expect(blocked.headers['ratelimit-remaining']).toBe('0');
    expect(blocked.headers['ratelimit-reset']).toBeDefined();
    expect(blocked.headers['ratelimit-policy']).toBe(`${RATE_LIMITS.messagesPerMinute};w=60`);

    expect((await post('tok-b', 'other user')).status).toBe(201);
  });

  test('unauthenticated posts are rejected by auth (401) before counting', async () => {
    const res = await request(app).post('/api/v2/rooms/general/messages').send({ text: 'x' });
    expect(res.status).toBe(401);
  });

  test('endorse: the 31st PATCH in a minute from one IP is 429 and not applied', async () => {
    for (let i = 0; i < RATE_LIMITS.endorsementsPerMinute; i++) {
      expect((await request(app).patch('/api/v2/reels/demo-1/endorse')).status).toBe(200);
    }
    const blocked = await request(app).patch('/api/v2/reels/demo-1/endorse');
    expect(blocked.status).toBe(429);
    expect((await Reel.findById('demo-1')).endorsements).toBe(RATE_LIMITS.endorsementsPerMinute);
  });

  test('RATE_LIMIT_DISABLED works outside production only', async () => {
    process.env.RATE_LIMIT_DISABLED = 'true';
    expect((await request(app).patch('/api/v2/reels/demo-1/endorse')).status).toBe(200);
    process.env.NODE_ENV = 'production';
    expect((await request(app).patch('/api/v2/reels/demo-1/endorse')).status).toBe(429);
  });

  test('public/llms.txt documents exactly the enforced defaults', () => {
    const llms = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'llms.txt'), 'utf8');
    expect(llms).toContain(`**${RATE_LIMITS.messagesPerMinute} requests per minute per user**`);
    expect(llms).toContain(`**${RATE_LIMITS.endorsementsPerMinute} requests per minute per client IP**`);
    for (const route of [
      'GET /api/v2/reels',
      'PATCH /api/v2/reels/{clip_id}/endorse',
      'GET /api/v2/rooms/{roomId}/messages',
      'POST /api/v2/rooms/{roomId}/messages',
      'GET /api/v2/health',
    ]) {
      expect(llms).toContain(route);
    }
    expect(llms).not.toMatch(/ghp_|AIza|PUSHER_SECRET=|localhost:\d+/);
  });
});
