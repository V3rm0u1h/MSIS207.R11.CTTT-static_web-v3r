const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Firebase Admin is mocked: tokens listed in USERS verify, everything else fails.
const mockVerify = jest.fn();
let mockConfigured = true;
jest.mock('../src/config/firebaseAdmin', () => ({
  getAdminAuth: () => (mockConfigured ? { verifyIdToken: mockVerify } : null),
}));

const app = require('../src/app');
const Message = require('../src/models/Message');
const { connectDB, disconnectDB } = require('../src/config/db');
const { ROOMS } = require('../src/lib/rooms');

const USERS = {
  'tok-khiem': { uid: 'uid-khiem', name: 'Khiem' },
  'tok-giang': { uid: 'uid-giang', email: 'giang@example.com' },
  'tok-mod': { uid: 'uid-mod', name: 'Mod', role: 'moderator' },
  'tok-weird': { uid: 'uid-w', name: 'W', role: 'superuser' },
  // Used ONLY by the rate-limit test: the limiter's memory store outlives
  // beforeEach, so any earlier post by the same uid would count too.
  'tok-rate': { uid: 'uid-rate', name: 'Rate' },
};
const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const post = (room, body, token = 'tok-khiem') =>
  request(app).post(`/api/v2/rooms/${room}/messages`).set(bearer(token)).send(body);
const history = (room, token = 'tok-khiem') => request(app).get(`/api/v2/rooms/${room}/messages`).set(bearer(token));

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('messages_test'));
  await Message.init();
});
afterAll(async () => {
  await disconnectDB();
  await mongod.stop();
});
beforeEach(async () => {
  mockConfigured = true;
  mockVerify.mockReset().mockImplementation(async (token) => {
    if (USERS[token]) return USERS[token];
    throw Object.assign(new Error('bad token'), { code: 'auth/argument-error' });
  });
  await Message.deleteMany({});
});

describe('verifyFirebaseToken Bearer guard (Express 5)', () => {
  test.each([
    ['no header', {}],
    ['wrong scheme', { Authorization: 'Basic abc' }],
    ['empty bearer', { Authorization: 'Bearer ' }],
    ['malformed token', { Authorization: 'Bearer <script>' }],
    ['invalid or expired token', { Authorization: 'Bearer tok-forged' }],
  ])('401 on %s, for reads and writes, and nothing is stored', async (_label, headers) => {
    const read = await request(app).get('/api/v2/rooms/appeal-hub/messages').set(headers);
    const write = await request(app).post('/api/v2/rooms/appeal-hub/messages').set(headers).send({ text: 'hi' });
    expect(read.status).toBe(401);
    expect(write.status).toBe(401);
    expect(write.body.error).toMatch(/^(Missing bearer token|Invalid or expired token)$/);
    expect(await Message.countDocuments()).toBe(0);
  });

  test('the token itself is never echoed back', async () => {
    const res = await request(app).get('/api/v2/rooms/appeal-hub/messages').set(bearer('tok-forged-secret'));
    expect(JSON.stringify(res.body)).not.toContain('tok-forged-secret');
  });

  test('503 when Firebase Admin is not configured (fails closed)', async () => {
    mockConfigured = false;
    expect((await post('appeal-hub', { text: 'hi' })).status).toBe(503);
  });
});

describe('dual rooms', () => {
  test('GET /api/v2/rooms lists exactly the two HW3 rooms (public)', async () => {
    const res = await request(app).get('/api/v2/rooms');
    expect(res.body.map((r) => r.id)).toEqual(['appeal-hub', 'hen-ho']);
    expect(res.body).toEqual(ROOMS);
  });

  test('an unknown room is 404, even with a valid token', async () => {
    expect((await post('general', { text: 'hi' })).status).toBe(404);
    expect((await history('../hen-ho')).status).toBe(404);
  });

  test('identity comes from the token; body identity fields are ignored; uid is never returned', async () => {
    const res = await post('hen-ho', { text: 'Hello Giang', senderName: 'Admin', senderUid: 'x', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ roomId: 'hen-ho', senderName: 'Khiem', role: 'member', text: 'Hello Giang' });
    expect(res.body.senderUid).toBeUndefined();
    const stored = await Message.findById(res.body._id);
    expect(stored.senderUid).toBe('uid-khiem');
  });

  test('email fallback for the name and unknown roles downgrade to member', async () => {
    expect((await post('hen-ho', { text: 'a' }, 'tok-giang')).body.senderName).toBe('giang@example.com');
    expect((await post('hen-ho', { text: 'b' }, 'tok-weird')).body.role).toBe('member');
    expect((await post('hen-ho', { text: 'c' }, 'tok-mod')).body.role).toBe('moderator');
  });

  test('rooms are isolated: each history holds only its own messages, oldest first', async () => {
    await post('appeal-hub', { text: 'hub 1' });
    await post('hen-ho', { text: 'henho 1' });
    await post('appeal-hub', { text: 'hub 2' });
    expect((await history('appeal-hub')).body.map((m) => m.text)).toEqual(['hub 1', 'hub 2']);
    expect((await history('hen-ho')).body.map((m) => m.text)).toEqual(['henho 1']);
  });

  test('text is sanitized and validated (400 on blank or too long)', async () => {
    expect((await post('appeal-hub', { text: ' a\u202Eb\u200B ' })).body.text).toBe('ab');
    expect((await post('appeal-hub', { text: '\u200B  ' })).status).toBe(400);
    expect((await post('appeal-hub', { text: 'x'.repeat(1001) })).status).toBe(400);
    expect((await post('appeal-hub', { text: 42 })).status).toBe(400);
    expect((await post('appeal-hub', {})).status).toBe(400);
  });

  test('rate limit: 11th post in a minute from one uid is 429, other users unaffected', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await post('appeal-hub', { text: `m${i}` }, 'tok-rate')).status);
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect((await post('appeal-hub', { text: 'ok' }, 'tok-giang')).status).toBe(201);
  });
});

describe('production configuration', () => {
  const { assertProductionEnv } = require('../src/server');
  const FULL = {
    NODE_ENV: 'production', MONGODB_URI: 'mongodb+srv://x', FIREBASE_PROJECT_ID: 'p',
    PUSHER_APP_ID: 'a', PUSHER_KEY: 'k', PUSHER_SECRET: 's', PUSHER_CLUSTER: 'ap1',
  };

  test('refuses to start with missing secrets or with the Auth Emulator', () => {
    expect(() => assertProductionEnv(FULL)).not.toThrow();
    expect(() => assertProductionEnv({ ...FULL, PUSHER_SECRET: '' })).toThrow(/PUSHER_SECRET/);
    expect(() => assertProductionEnv({ ...FULL, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' })).toThrow(/EMULATOR/);
    expect(() => assertProductionEnv({ NODE_ENV: 'development' })).not.toThrow();
  });

  test('CSP allows only the configured Pusher cluster and Firebase auth domain', () => {
    const { buildCsp } = require('../src/config/csp');
    const { directives } = buildCsp({ NODE_ENV: 'production', VITE_PUSHER_CLUSTER: 'ap1', VITE_FIREBASE_AUTH_DOMAIN: 'hw3.firebaseapp.com', VITE_FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' });
    expect(directives['connect-src']).toContain('wss://ws-ap1.pusher.com');
    expect(directives['frame-src']).toEqual(['https://hw3.firebaseapp.com']);
    expect(directives['connect-src'].join(' ')).not.toContain('9099');
  });

  test('serves the built SPA with a fallback, but never for /api', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw3-dist-'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>hw3</title>');
    process.env.CLIENT_DIST = dir;
    jest.resetModules();
    const { createApp } = require('../src/app');
    const prodApp = createApp({ serveClient: true });
    const page = await request(prodApp).get('/rooms/hen-ho');
    expect(page.status).toBe(200);
    expect(page.text).toContain('<title>hw3</title>');
    expect(page.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect((await request(prodApp).get('/api/v2/nope')).status).toBe(404);
    // Missing files are 404, not index.html with 200 (Lighthouse flagged
    // robots.txt as invalid; a stale /assets/*.js would fail with a MIME error).
    for (const missing of ['/robots.txt', '/assets/index-stale.js', '/favicon.ico']) {
      const res = await request(prodApp).get(missing);
      expect(res.status).toBe(404);
      expect(res.text).not.toContain('<title>hw3</title>');
    }
    delete process.env.CLIENT_DIST;
  });
});
