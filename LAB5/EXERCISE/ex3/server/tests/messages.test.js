// High-volume functional tests: rate limits are covered in rateLimit.test.js.
process.env.RATE_LIMIT_DISABLED = 'true';
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Firebase Admin is mocked: tokens "good-*" verify, everything else fails.
const mockVerify = jest.fn();
let mockConfigured = true;
jest.mock('../src/config/firebaseAdmin', () => ({
  getAdminAuth: () => (mockConfigured ? { verifyIdToken: mockVerify } : null),
}));

const app = require('../src/app');
const Message = require('../src/models/Message');
const { connectDB, disconnectDB } = require('../src/config/db');

const USERS = {
  'good-lan': { uid: 'uid-lan', name: 'Lan Nguyen' },
  'good-mod': { uid: 'uid-mod', email: 'mod@example.com', role: 'moderator' },
  'good-weird': { uid: 'uid-w', name: 'W', role: 'superuser' },
};
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const post = (room, body, token = 'good-lan') =>
  request(app).post(`/api/v2/rooms/${room}/messages`).set(auth(token)).send(body);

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

describe('Message schema', () => {
  test('normalized fields, timestamps, and validation rules', async () => {
    const m = await Message.create({ roomId: 'general', senderUid: 'u', senderName: ' Lan ', text: ' hi ' });
    expect(m.role).toBe('member');
    expect(m.senderName).toBe('Lan');
    expect(m.text).toBe('hi');
    expect(m.createdAt).toBeInstanceOf(Date);
    expect(m.updatedAt).toBeInstanceOf(Date);

    const bad = [
      {},
      { roomId: 'Bad Room!', senderUid: 'u', senderName: 'n', text: 't' },
      { roomId: 'general', senderUid: 'u', senderName: 'n', text: '   ' },
      { roomId: 'general', senderUid: 'u', senderName: 'n', text: 'x'.repeat(1001) },
      { roomId: 'general', senderUid: 'u', senderName: 'n', text: 't', role: 'owner' },
    ];
    for (const doc of bad) {
      await expect(Message.create(doc)).rejects.toThrow(mongoose.Error.ValidationError);
    }
  });

  test('history index { roomId: 1, createdAt: -1 } exists', async () => {
    const indexes = await Message.collection.indexes();
    expect(indexes.some((i) => JSON.stringify(i.key) === JSON.stringify({ roomId: 1, createdAt: -1 }))).toBe(true);
  });
});

describe('verifyFirebaseToken', () => {
  test('401 without a bearer token, 401 for a bad token, token never echoed', async () => {
    const none = await request(app).get('/api/v2/rooms/general/messages');
    expect(none.status).toBe(401);
    expect(none.body).toEqual({ error: 'Missing bearer token' });

    const basic = await request(app).get('/api/v2/rooms/general/messages').set('Authorization', 'Basic abc');
    expect(basic.status).toBe(401);

    const bad = await request(app).get('/api/v2/rooms/general/messages').set(auth('forged.token.value'));
    expect(bad.status).toBe(401);
    expect(bad.body).toEqual({ error: 'Invalid or expired token' });
    expect(JSON.stringify(bad.body)).not.toContain('forged');
  });

  test('503 when Firebase Admin is not configured', async () => {
    mockConfigured = false;
    const res = await post('general', { text: 'hi' });
    expect(res.status).toBe(503);
    expect(await Message.countDocuments()).toBe(0);
  });
});

describe('POST /api/v2/rooms/:roomId/messages', () => {
  test('creates a message with identity from the verified token (201)', async () => {
    const res = await post('general', { text: 'Handcam footage please' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      roomId: 'general', senderUid: 'uid-lan', senderName: 'Lan Nguyen', role: 'member', text: 'Handcam footage please',
    });
    expect(typeof res.body._id).toBe('string');
    expect(res.body.createdAt).toBeTruthy();
  });

  test('ignores spoofed senderUid / senderName / role in the body', async () => {
    const res = await post('general', { text: 'hi', senderUid: 'admin', senderName: 'Admin', role: 'admin', roomId: 'other' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ senderUid: 'uid-lan', senderName: 'Lan Nguyen', role: 'member', roomId: 'general' });
  });

  test('role comes from a valid custom claim only; name falls back to email', async () => {
    const mod = await post('general', { text: 'mod here' }, 'good-mod');
    expect(mod.body).toMatchObject({ role: 'moderator', senderName: 'mod@example.com' });
    const weird = await post('general', { text: 'x' }, 'good-weird');
    expect(weird.body.role).toBe('member');
  });

  test('400 for invalid text or roomId (central error middleware)', async () => {
    expect((await post('general', { text: '' })).status).toBe(400);
    expect((await post('general', { text: 42 })).status).toBe(400);
    expect((await post('general', {})).status).toBe(400);
    expect((await post('general', { text: 'x'.repeat(1001) })).status).toBe(400);
    const badRoom = await post('BAD_ROOM', { text: 'hi' });
    expect(badRoom.status).toBe(400);
    expect(badRoom.body).toEqual({ error: 'Invalid roomId' });
    expect(await Message.countDocuments()).toBe(0);
  });
});

describe('GET /api/v2/rooms/:roomId/messages', () => {
  test('returns the latest messages oldest -> newest, isolated per room, limit clamped', async () => {
    for (let i = 1; i <= 5; i++) await post('general', { text: `g${i}` });
    await post('petition', { text: 'p1' });

    const res = await request(app).get('/api/v2/rooms/general/messages').set(auth('good-lan'));
    expect(res.status).toBe(200);
    expect(res.body.map((m) => m.text)).toEqual(['g1', 'g2', 'g3', 'g4', 'g5']);

    const last2 = await request(app).get('/api/v2/rooms/general/messages?limit=2').set(auth('good-lan'));
    expect(last2.body.map((m) => m.text)).toEqual(['g4', 'g5']);

    const clamped = await request(app).get('/api/v2/rooms/general/messages?limit=0').set(auth('good-lan'));
    expect(clamped.body).toHaveLength(1);

    const petition = await request(app).get('/api/v2/rooms/petition/messages').set(auth('good-lan'));
    expect(petition.body.map((m) => m.text)).toEqual(['p1']);
  });
});
