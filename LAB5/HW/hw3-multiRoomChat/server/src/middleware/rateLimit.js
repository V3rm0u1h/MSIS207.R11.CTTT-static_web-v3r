const { rateLimit } = require('express-rate-limit');

// POST /api/v2/rooms/:roomId/messages: 10 per minute per verified uid.
const MESSAGES_PER_MINUTE = 10;

const positiveInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

// Runs after verifyFirebaseToken, so the key is the verified uid.
const messageLimiter = rateLimit({
  windowMs: 60_000,
  limit: positiveInt(process.env.RATE_LIMIT_MESSAGES_PER_MIN, MESSAGES_PER_MINUTE),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `uid:${req.user.uid}`,
  handler: (req, res) => res.status(429).json({ error: 'Too many requests' }),
});

module.exports = { messageLimiter, MESSAGES_PER_MINUTE };
