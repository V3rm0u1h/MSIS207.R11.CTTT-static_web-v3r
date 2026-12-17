const { MongoMemoryReplSet } = require('mongodb-memory-server');
const Message = require('../src/models/Message');
const { connectDB, disconnectDB } = require('../src/config/db');
const { startChangeStream, PIPELINE, EVENT } = require('../src/changeStream');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await sleep(25);
  }
  throw new Error('condition not met in time');
};
const msg = (over = {}) => ({ roomId: 'appeal-hub', senderUid: 'uid-secret', senderName: 'Khiem', text: 'hello', ...over });

let rs;
let handle;
let pusher;
const logger = { error: jest.fn() };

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
  pusher = { trigger: jest.fn().mockResolvedValue({}) };
  handle = startChangeStream(pusher, { logger, retryMs: 50, maxRetryMs: 200 });
  // The stream opens asynchronously: probe until one insert is broadcast.
  await until(async () => {
    await Message.create(msg({ text: 'probe' }));
    await sleep(100);
    return pusher.trigger.mock.calls.length > 0;
  });
  await sleep(150);
  pusher.trigger.mockClear();
});
afterEach(async () => {
  await handle.stop();
  await Message.deleteMany({});
});

test('pipeline is scoped: inserts only, two rooms only, public fields only', () => {
  expect(PIPELINE[0].$match).toEqual({ operationType: 'insert', 'fullDocument.roomId': { $in: ['appeal-hub', 'hen-ho'] } });
  expect(Object.keys(PIPELINE[1].$project)).not.toContain('fullDocument.senderUid');
});

test("each insert goes only to its own room's channel with event 'new-message'", async () => {
  await Message.create(msg({ roomId: 'hen-ho', text: 'for Giang' }));
  await until(() => pusher.trigger.mock.calls.length === 1);
  const [channel, event, payload] = pusher.trigger.mock.calls[0];
  expect(channel).toBe('room-hen-ho');
  expect(event).toBe(EVENT);
  expect(EVENT).toBe('new-message');
  expect(payload).toEqual({ _id: expect.any(String), roomId: 'hen-ho', senderName: 'Khiem', role: 'member', text: 'for Giang', createdAt: expect.any(Date) });
  expect(JSON.stringify(payload)).not.toContain('uid-secret');
});

test('out-of-scope writes are never broadcast: updates, deletes and unknown rooms', async () => {
  const doc = await Message.create(msg({ text: 'original' }));
  await until(() => pusher.trigger.mock.calls.length === 1);
  pusher.trigger.mockClear();
  await Message.updateOne({ _id: doc._id }, { text: 'edited' });
  await Message.deleteOne({ _id: doc._id });
  // Bypasses Mongoose validation on purpose: a rogue writer to another room.
  await Message.collection.insertOne({ ...msg({ roomId: 'general' }), createdAt: new Date() });
  await Message.create(msg({ text: 'sentinel' }));
  await until(() => pusher.trigger.mock.calls.length >= 1);
  await sleep(200);
  expect(pusher.trigger.mock.calls.map(([, , p]) => p.text)).toEqual(['sentinel']);
});

test('25 inserts across both rooms: 25 broadcasts, in order per room', async () => {
  for (let i = 0; i < 25; i += 1) await Message.create(msg({ roomId: i % 2 ? 'hen-ho' : 'appeal-hub', text: `m${i}` }));
  await until(() => pusher.trigger.mock.calls.length === 25);
  const hub = pusher.trigger.mock.calls.filter(([c]) => c === 'room-appeal-hub').map(([, , p]) => p.text);
  expect(hub).toEqual(Array.from({ length: 13 }, (_, k) => `m${k * 2}`));
});

test('a failing trigger is logged, not thrown, and the stream keeps going', async () => {
  await handle.stop();
  const flaky = { trigger: jest.fn().mockRejectedValueOnce(new Error('pusher down')).mockResolvedValue({}) };
  handle = startChangeStream(flaky, { logger, retryMs: 50 });
  await until(async () => {
    await Message.create(msg({ text: 'probe-2' }));
    await sleep(100);
    return flaky.trigger.mock.calls.length >= 2;
  });
  expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('pusher.trigger failed for room-appeal-hub: pusher down'));
});
