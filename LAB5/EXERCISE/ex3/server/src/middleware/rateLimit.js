const { rateLimit } = require('express-rate-limit');

// Enforced limits; the defaults are the numbers published in public/llms.txt.
const RATE_LIMITS = Object.freeze({
  messagesPerMinute: 10, // POST /api/v2/rooms/:roomId/messages, per Firebase uid
  endorsementsPerMinute: 30, // PATCH /api/v2/reels/:id/endorse, per client IP
});

const WINDOW_MS = 60 * 1000;

const positiveInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

// Stress tests may switch limits off, but never in production.
const limitsDisabled = () =>
  process.env.RATE_LIMIT_DISABLED === 'true' && process.env.NODE_ENV !== 'production';

const tooMany = (req, res) => res.status(429).json({ error: 'Too many requests' });

function createLimiter({ limit, keyGenerator }) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-6', // RateLimit-Limit / -Remaining / -Reset + RateLimit-Policy
    legacyHeaders: false,
    skip: limitsDisabled,
    handler: tooMany,
    ...(keyGenerator ? { keyGenerator } : {}),
  });
}

// Runs after verifyFirebaseToken, so the key is the verified uid.
const messageLimiter = createLimiter({
  limit: positiveInt(process.env.RATE_LIMIT_MESSAGES_PER_MIN, RATE_LIMITS.messagesPerMinute),
  keyGenerator: (req) => `uid:${req.user.uid}`,
});

// Default key generator: client IP (IPv6-safe).
const endorseLimiter = createLimiter({
  limit: positiveInt(process.env.RATE_LIMIT_ENDORSE_PER_MIN, RATE_LIMITS.endorsementsPerMinute),
});

module.exports = { RATE_LIMITS, messageLimiter, endorseLimiter };
