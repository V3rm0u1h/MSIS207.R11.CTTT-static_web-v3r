const { EventEmitter } = require('node:events');
const express = require('express');
const { z } = require('zod');
const ChatMessage = require('../models/ChatMessage');
const { hashVoterId } = require('../lib/voter');
const { sanitizeText, hasMarkupOrLink } = require('../lib/sanitize');
const { HttpError } = require('../lib/httpError');
const { writeLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const bus = new EventEmitter();
bus.setMaxListeners(1000);

const ChatBody = z.strictObject({
  author: z.string().min(1).max(40),
  text: z.string().min(1).max(500).refine((t) => !hasMarkupOrLink(t), 'text must not contain markup or links'),
});

// Public shape: never the voter hash.
const toPublic = (m) => ({ _id: String(m._id), author: m.author, text: m.text, createdAt: m.createdAt });

function requireVoter(req, res, next) {
  req.voterHash = hashVoterId(req.get('X-Voter-Id'));
  next();
}

router.get('/api/v2/chat/messages', async (req, res) => {
  const latest = await ChatMessage.find().sort({ createdAt: -1, _id: -1 }).limit(50);
  res.json(latest.reverse().map(toPublic));
});

router.post('/api/v2/chat/messages', requireVoter, writeLimiter(), async (req, res) => {
  const raw = req.body ?? {};
  const candidate = {
    ...raw,
    ...(typeof raw.author === 'string' ? { author: sanitizeText(raw.author) } : {}),
    ...(typeof raw.text === 'string' ? { text: sanitizeText(raw.text) } : {}),
  };
  const parsed = ChatBody.safeParse(candidate);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
  }
  const message = await ChatMessage.create({ ...parsed.data, voterHash: req.voterHash });
  const body = toPublic(message);
  bus.emit('message', body);
  res.status(201).json(body);
});

// Server-Sent Events stream of new messages. One listener per connection,
// removed when the client disconnects, so closed tabs do not leak listeners.
router.get('/api/v2/chat/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  const send = (message) => res.write(`event: chat-message\ndata: ${JSON.stringify(message)}\n\n`);
  bus.on('message', send);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(heartbeat);
    bus.off('message', send);
  });
});

router.listenerCount = () => bus.listenerCount('message');

module.exports = router;
