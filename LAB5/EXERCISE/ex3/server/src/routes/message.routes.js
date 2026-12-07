const express = require('express');
const Message = require('../models/Message');
const { verifyFirebaseToken } = require('../middleware/auth.middleware');
const { messageLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const { ROOM_ID } = Message;

const clampLimit = (value) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) ? Math.min(Math.max(n, 1), 100) : 50;
};

// Reject bad room ids before touching the database.
router.param('roomId', (req, res, next, roomId) => {
  if (!ROOM_ID.test(roomId)) return res.status(400).json({ error: 'Invalid roomId' });
  return next();
});

// Latest messages in a room, returned oldest -> newest for display.
router.get('/api/v2/rooms/:roomId/messages', verifyFirebaseToken, async (req, res) => {
  const messages = await Message.find({ roomId: req.params.roomId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(clampLimit(req.query.limit))
    .lean();
  res.json(messages.reverse());
});

// Identity fields come from the verified token, never from the body.
router.post('/api/v2/rooms/:roomId/messages', verifyFirebaseToken, messageLimiter, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text : undefined;
  const message = await Message.create({
    roomId: req.params.roomId,
    senderUid: req.user.uid,
    senderName: req.user.name,
    role: req.user.role,
    text,
  });
  res.status(201).json(message);
});

module.exports = router;
