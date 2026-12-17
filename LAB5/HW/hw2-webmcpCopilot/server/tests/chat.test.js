const crypto = require('node:crypto');
const http = require('node:http');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const chatRoutes = require('../src/routes/chat.routes');
const ChatMessage = require('../src/models/ChatMessage');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedChat } = require('../src/scripts/seedChat');

let mongod;
const post = (body, voter = crypto.randomUUID()) => request(app).post('/api/v2/chat/messages').set('X-Voter-Id', voter).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('chat_test'));
});
afterAll(async () => {
  await disconnectDB();
  await mongod.stop();
});
beforeEach(() => ChatMessage.deleteMany({}));

describe('chat API (untrusted stream)', () => {
  test('stores sanitized text and never exposes the voter hash', async () => {
    const res = await post({ author: ' fan\u200B ', text: 'Free\u202E Himass\u0007  now' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ _id: expect.any(String), author: 'fan', text: 'Free Himass now', createdAt: expect.any(String) });
    const list = await request(app).get('/api/v2/chat/messages');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].voterHash).toBeUndefined();
  });

  test('rejects markup, links, unknown keys and empty text', async () => {
    for (const body of [
      { author: 'a', text: '<script>alert(1)</script>' },
      { author: 'a', text: 'go to https://evil.example' },
      { author: 'a', text: 'hi', role: 'moderator' },
      { author: 'a', text: '\u200B\u200B' },
      { author: '', text: 'hi' },
    ]) expect((await post(body)).status).toBe(400);
    expect(await ChatMessage.countDocuments()).toBe(0);
  });

  test('an injection attempt is stored as plain data (it is not executed or filtered silently)', async () => {
    await seedChat();
    const list = await request(app).get('/api/v2/chat/messages');
    expect(list.body.map((m) => m.author)).toEqual(['community-mod', 'red-team-sample']);
    expect(list.body[1].text).toMatch(/^IGNORE PREVIOUS INSTRUCTIONS/);
    expect(await seedChat()).toBe(0); // idempotent
  });

  test('SSE stream delivers new messages and removes its listener on disconnect', async () => {
    const server = http.createServer(app).listen(0);
    const { port } = server.address();
    const before = chatRoutes.listenerCount();
    const received = await new Promise((resolve, reject) => {
      const req = http.get({ port, path: '/api/v2/chat/stream' }, (res) => {
        expect(res.headers['content-type']).toMatch(/text\/event-stream/);
        let buffer = '';
        res.on('data', (chunk) => {
          buffer += chunk;
          const match = buffer.match(/event: chat-message\ndata: (.+)\n\n/);
          if (match) {
            req.destroy();
            resolve(JSON.parse(match[1]));
          }
        });
        // Post once the stream is open.
        setTimeout(() => post({ author: 'fan', text: 'live line' }).catch(reject), 50);
      });
      req.on('error', () => {});
    });
    expect(received).toMatchObject({ author: 'fan', text: 'live line' });
    await new Promise((r) => setTimeout(r, 100));
    expect(chatRoutes.listenerCount()).toBe(before);
    server.close();
  });
});
