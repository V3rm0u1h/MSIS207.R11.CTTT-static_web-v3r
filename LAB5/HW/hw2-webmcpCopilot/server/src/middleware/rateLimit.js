const { rateLimit } = require('express-rate-limit');

// Writes are limited per voter (the hashed X-Voter-Id that the route has
// already validated), falling back to the client IP. Draft-7 RateLimit-*
// headers tell agents when to retry; llms.txt documents the same numbers.
const WRITE_LIMIT_PER_MIN = 10;

function writeLimiter(limit = WRITE_LIMIT_PER_MIN) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => req.voterHash,
    message: { error: 'Too many requests' },
  });
}

module.exports = { writeLimiter, WRITE_LIMIT_PER_MIN };
