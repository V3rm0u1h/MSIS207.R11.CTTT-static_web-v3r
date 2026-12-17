// Scoped MongoDB change stream -> Pusher (continued from ex3).
// Scoped means three things:
//   1. only inserts are watched;
//   2. only inserts into the two HW3 rooms ($in ROOM_IDS) pass the filter;
//   3. the database projects the public fields only, so senderUid never even
//      reaches this process through the stream.
// Each insert goes to exactly one channel, room-<roomId>, event 'new-message'
// (slide 26). Change streams need a replica set.
const Message = require('./models/Message');
const { ROOM_IDS } = require('./lib/rooms');

const EVENT = 'new-message';

const PIPELINE = Object.freeze([
  { $match: { operationType: 'insert', 'fullDocument.roomId': { $in: [...ROOM_IDS] } } },
  {
    $project: {
      operationType: 1,
      'fullDocument._id': 1,
      'fullDocument.roomId': 1,
      'fullDocument.senderName': 1,
      'fullDocument.role': 1,
      'fullDocument.text': 1,
      'fullDocument.createdAt': 1,
    },
  },
]);

const toPayload = (doc) => ({
  _id: doc._id.toString(),
  roomId: doc.roomId,
  senderName: doc.senderName,
  role: doc.role,
  text: doc.text,
  createdAt: doc.createdAt,
});

// A failed trigger is logged, never an unhandled rejection in the listener.
function createResilientPusher(client, logger) {
  return {
    async trigger(channel, event, data) {
      try {
        return await client.trigger(channel, event, data);
      } catch (err) {
        logger.error(`[changeStream] pusher.trigger failed for ${channel}: ${err.message}`);
        return undefined;
      }
    },
  };
}

function startChangeStream(pusherClient, { logger = console, retryMs = 1000, maxRetryMs = 30000 } = {}) {
  const pusher = createResilientPusher(pusherClient, logger);
  let current = null;
  let stopped = false;
  let timer = null;
  let delay = retryMs;
  let lastId = null;

  const broadcast = (doc) => pusher.trigger(`room-${doc.roomId}`, EVENT, toPayload(doc));

  function open() {
    const stream = Message.watch(PIPELINE);
    stream.on('change', async (change) => {
      const doc = change.fullDocument;
      lastId = doc._id;
      delay = retryMs;
      await broadcast(doc);
    });
    // Anything that reaches 'error' closed the stream: restart with back-off.
    stream.on('error', (err) => {
      logger.error(`[changeStream] stream error: ${err.message}`);
      scheduleRestart();
    });
    current = stream;
    return stream;
  }

  // Re-broadcast inserts made while the stream was down (clients de-dup by _id).
  async function catchUp() {
    if (!lastId) return;
    const missed = await Message.find({ _id: { $gt: lastId }, roomId: { $in: [...ROOM_IDS] } }).sort({ _id: 1 }).lean();
    for (const doc of missed) {
      await broadcast(doc);
      lastId = doc._id;
    }
  }

  function scheduleRestart() {
    if (stopped || timer) return;
    const old = current;
    current = null;
    old?.close().catch(() => {});
    timer = setTimeout(async () => {
      timer = null;
      if (stopped) return;
      open();
      try {
        await catchUp();
      } catch (err) {
        logger.error(`[changeStream] catch-up failed: ${err.message}`);
      }
    }, delay);
    delay = Math.min(delay * 2, maxRetryMs);
  }

  open();

  return {
    get stream() {
      return current;
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
      const stream = current;
      current = null;
      if (stream) await stream.close();
    },
  };
}

module.exports = { startChangeStream, PIPELINE, EVENT };
