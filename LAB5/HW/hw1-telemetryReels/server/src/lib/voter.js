const crypto = require('node:crypto');
const { HttpError } = require('./httpError');

// Each browser sends a random UUID v4 in X-Voter-Id. The raw id is never
// stored: AppealSignature keeps only HMAC-SHA256(secret, id), so the
// signatures collection cannot be joined back to a browser by itself.
const VOTER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEV_SECRET = 'hw1-local-dev-only-secret';

function voterSecret() {
  const secret = process.env.VOTER_HASH_SECRET;
  if (typeof secret === 'string' && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('VOTER_HASH_SECRET (16+ chars) is required in production');
  }
  return DEV_SECRET;
}

function hashVoterId(voterId) {
  if (typeof voterId !== 'string' || !VOTER_ID.test(voterId)) {
    throw new HttpError(400, 'X-Voter-Id must be a UUID v4');
  }
  return crypto.createHmac('sha256', voterSecret()).update(voterId.toLowerCase()).digest('hex');
}

// Optional variant for read routes: no header means "anonymous", but a
// malformed header is still a client error.
function optionalVoterHash(req) {
  const raw = req.get('X-Voter-Id');
  return raw === undefined ? null : hashVoterId(raw);
}

module.exports = { hashVoterId, optionalVoterHash, voterSecret, VOTER_ID };
