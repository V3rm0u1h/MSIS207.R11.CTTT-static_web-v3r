const express = require('express');
const Message = require('../models/Message');
const { ROOMS, isRoomId } = require('../lib/rooms');
const { sanitizeText } = require('../lib/sanitize');
const { verifyFirebaseToken } = require('../middleware/auth.middleware');
const { messageLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const clampLimit = (value) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) ? Math.min(Math.max(n, 1), 100) : 50;
};

// Public shape: the sender's uid never leaves the server.
const toPublic = (m) => ({
  _id: String(m._id),
  roomId: m.roomId,
  senderName: m.senderName,
  role: m.role,
  text: m.text,
  createdAt: m.createdAt,
});

router.get('/api/v2/rooms', (req, res) => {
  res.json(ROOMS);
});

// Unknown rooms are 404 before the token is even checked for them.
router.param('roomId', (req, res, next, roomId) => {
  if (!isRoomId(roomId)) return res.status(404).json({ error: 'Room not found' });
  return next();
});

router.get('/api/v2/rooms/:roomId/messages', verifyFirebaseToken, async (req, res) => {
  const messages = await Message.find({ roomId: req.params.roomId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(clampLimit(req.query.limit));
  res.json(messages.reverse().map(toPublic));
});

router.post('/api/v2/rooms/:roomId/messages', verifyFirebaseToken, messageLimiter, async (req, res) => {
  const raw = req.body?.text;
  const message = await Message.create({
    roomId: req.params.roomId,
    senderUid: req.user.uid,
    senderName: req.user.name,
    role: req.user.role,
    text: typeof raw === 'string' ? sanitizeText(raw, { multiline: true }) : undefined,
  });
  res.status(201).json(toPublic(message));
});

module.exports = router;
