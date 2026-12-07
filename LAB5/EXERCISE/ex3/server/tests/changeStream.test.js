// High-volume functional tests: rate limits are covered in rateLimit.test.js.
process.env.RATE_LIMIT_DISABLED = 'true';
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

jest.mock('../src/config/firebaseAdmin', () => ({
  getAdminAuth: () => ({ verifyIdToken: async () => ({ uid: 'uid-lan', name: 'Lan Nguyen' }) }),
}));

const app = require('../src/app');
const Message = require('../src/models/Message');
const { connectDB, disconnectDB } = require('../src/config/db');
const { createPusher } = require('../src/config/pusher');
const { startChangeStream } = require('../changeStream');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(25);
  }
  throw new Error('condition not met in time');
};
const msg = (over = {}) => ({ roomId: 'general', senderUid: 'u1', senderName: 'Lan', text: 'hello', ...over });

let rs;
let handle;
let pusher;
let logger;

// Change streams open asynchronously: insert probes until one is broadcast.
async function startReady() {
  handle = startChangeStream(pusher, { logger, retryMs: 50, maxRetryMs: 200 });
  await until(async () => {
    await Message.create(msg({ roomId: 'warmup', text: 'probe' }));
    await sleep(100);
    return pusher.trigger.mock.calls.length > 0;
  }, 10000);
  await sleep(150);
  pusher.trigger.mockClear();
}

beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDB(rs.getUri('stream_test'));
  await Message.init();
});
afterAll(async () => {
  await disconnectDB();
  await rs.stop();
});
beforeEach(async () => {
  await Message.deleteMany({});
  pusher = { trigger: jest.fn().mockResolvedValue({ status: 200 }) };
  logger = { error: jest.fn() };
  await startReady();
});
afterEach(async () => {
  await handle?.stop();
});

describe('server/changeStream.js', () => {
  test('contains the required watch + trigger code', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'changeStream.js'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain("const messageStream = Message.watch([\n      { $match: { operationType: 'insert' } }\n    ]);");
    expect(src).toContain("await pusher.trigger(`room-${doc.roomId}`, 'chat-message', {");
    expect(src).toContain('_id: doc._id.toString(),');
  });

  test('an insert triggers exactly one room-<roomId> chat-message with the required payload', async () => {
    const doc = await Message.create(msg({ text: 'Show the handcam' }));
    await until(() => pusher.trigger.mock.calls.length === 1);
    await sleep(150);
    expect(pusher.trigger).toHaveBeenCalledTimes(1);
    const [channel, event, payload] = pusher.trigger.mock.calls[0];
    expect(channel).toBe('room-general');
    expect(event).toBe('chat-message');
    expect(payload).toEqual({
      _id: doc._id.toString(),
      text: 'Show the handcam',
      senderName: 'Lan',
      createdAt: doc.createdAt,
    });
    expect(typeof payload._id).toBe('string');
  });

  test('updates and deletes are not broadcast', async () => {
    const doc = await Message.create(msg());
    await until(() => pusher.trigger.mock.calls.length === 1);
    pusher.trigger.mockClear();
    await Message.updateOne({ _id: doc._id }, { $set: { text: 'edited' } });
    await Message.deleteOne({ _id: doc._id });
    await sleep(400);
    expect(pusher.trigger).not.toHaveBeenCalled();
  });

  test('a failing pusher.trigger is logged, never unhandled, and the stream keeps going', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    pusher.trigger.mockRejectedValueOnce(new Error('pusher 500'));

    await Message.create(msg({ text: 'first' }));
    await until(() => logger.error.mock.calls.length === 1);
    await Message.create(msg({ text: 'second' }));
    await until(() => pusher.trigger.mock.calls.length === 2);
    await sleep(100);

    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(logger.error.mock.calls[0][0]).toMatch(/pusher\.trigger failed for room-general: pusher 500/);
    expect(pusher.trigger.mock.calls[1][2].text).toBe('second');
  });

  test('after a stream error it restarts with back-off and catches up on missed inserts', async () => {
    const live = await Message.create(msg({ text: 'before' }));
    await until(() => pusher.trigger.mock.calls.length === 1);
    pusher.trigger.mockClear();

    const broken = handle.stream;
    broken.emit('error', new Error('simulated failure'));
    // Inserted while the stream is down (restart delay 50 ms)
    const missed = await Message.create(msg({ roomId: 'petition', text: 'during outage' }));

    await until(() => pusher.trigger.mock.calls.some((c) => c[2]._id === missed._id.toString()));
    expect(handle.stream).not.toBe(broken);
    expect(logger.error.mock.calls[0][0]).toMatch(/stream error: simulated failure/);
    const ids = pusher.trigger.mock.calls.map((c) => c[2]._id);
    expect(ids).not.toContain(live._id.toString());
    expect(pusher.trigger.mock.calls.find((c) => c[2]._id === missed._id.toString())[0]).toBe('room-petition');

    // And the new stream is live
    pusher.trigger.mockClear();
    await sleep(300);
    const after = await Message.create(msg({ text: 'after restart' }));
    await until(() => pusher.trigger.mock.calls.some((c) => c[2]._id === after._id.toString()));
  });

  test('stop() closes the stream: later inserts are not broadcast', async () => {
    await handle.stop();
    await Message.create(msg({ text: 'after stop' }));
    await sleep(400);
    expect(pusher.trigger).not.toHaveBeenCalled();
    handle = null;
  });

  test('end to end: POST /api/v2/rooms/:roomId/messages -> insert -> one broadcast', async () => {
    const res = await request(app)
      .post('/api/v2/rooms/handcam/messages')
      .set('Authorization', 'Bearer good-token')
      .send({ text: 'Telemetry now', senderName: 'spoofed' });
    expect(res.status).toBe(201);
    await until(() => pusher.trigger.mock.calls.length === 1);
    await sleep(150);
    expect(pusher.trigger).toHaveBeenCalledTimes(1);
    expect(pusher.trigger.mock.calls[0]).toEqual([
      'room-handcam',
      'chat-message',
      { _id: res.body._id, text: 'Telemetry now', senderName: 'Lan Nguyen', createdAt: expect.any(Date) },
    ]);
  });
});

describe('createPusher', () => {
  test('returns null unless every PUSHER_* variable is set', () => {
    expect(createPusher({})).toBeNull();
    expect(createPusher({ PUSHER_APP_ID: '1', PUSHER_KEY: 'k', PUSHER_CLUSTER: 'ap1' })).toBeNull();
    const client = createPusher({ PUSHER_APP_ID: '1', PUSHER_KEY: 'k', PUSHER_SECRET: 's', PUSHER_CLUSTER: 'ap1' });
    expect(typeof client.trigger).toBe('function');
  });
});
