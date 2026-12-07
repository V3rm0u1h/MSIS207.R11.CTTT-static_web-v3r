// MongoDB change stream -> Pusher broadcaster (Exercise 2.2).
// Requires a replica set (change streams are not available on a standalone mongod).
const Message = require('./src/models/Message');

// Wraps the Pusher client so a failed trigger is logged instead of becoming an
// unhandled rejection inside the async 'change' listener (which would crash Node).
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

const toPayload = (doc) => ({
  _id: doc._id.toString(),
  text: doc.text,
  senderName: doc.senderName,
  createdAt: doc.createdAt,
});

function startChangeStream(pusherClient, { logger = console, retryMs = 1000, maxRetryMs = 30000 } = {}) {
  const pusher = createResilientPusher(pusherClient, logger);
  let current = null;
  let stopped = false;
  let timer = null;
  let delay = retryMs;
  let lastId = null;

  function open() {
    // ---- Required change stream (PRD 04 §3.1) ----
    const messageStream = Message.watch([
      { $match: { operationType: 'insert' } }
    ]);

    messageStream.on('change', async (change) => {
      const doc = change.fullDocument;
      await pusher.trigger(`room-${doc.roomId}`, 'chat-message', {
        _id: doc._id.toString(),
        text: doc.text,
        senderName: doc.senderName,
        createdAt: doc.createdAt
      });
    });
    // ---- end required block ----

    // Bookkeeping for catch-up after a restart; a healthy event resets back-off.
    messageStream.on('change', (change) => {
      lastId = change.fullDocument._id;
      delay = retryMs;
    });

    // The driver already resumes transparently after resumable (network)
    // errors. Anything that reaches 'error' closed the stream: restart it.
    messageStream.on('error', (err) => {
      logger.error(`[changeStream] stream error: ${err.message}`);
      scheduleRestart();
    });

    current = messageStream;
    return messageStream;
  }

  // Re-broadcast inserts that happened while the stream was down. Clients
  // de-duplicate by _id, so an overlap with live events is harmless.
  async function catchUp() {
    if (!lastId) return;
    const missed = await Message.find({ _id: { $gt: lastId } }).sort({ _id: 1 }).lean();
    for (const doc of missed) {
      await pusher.trigger(`room-${doc.roomId}`, 'chat-message', toPayload(doc));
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

module.exports = { startChangeStream };
