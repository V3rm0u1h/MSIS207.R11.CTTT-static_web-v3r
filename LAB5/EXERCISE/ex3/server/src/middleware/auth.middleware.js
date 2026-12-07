const { getAdminAuth } = require('../config/firebaseAdmin');
const { ROLES } = require('../models/Message');

const BEARER = /^Bearer ([A-Za-z0-9._-]+)$/;

// Verifies the Firebase ID token in `Authorization: Bearer <token>` and sets
// req.user from the token's verified claims. The token is never logged.
async function verifyFirebaseToken(req, res, next) {
  const auth = getAdminAuth();
  if (!auth) {
    return res.status(503).json({ error: 'Authentication is not configured' });
  }

  const match = BEARER.exec(req.get('authorization') || '');
  if (!match) {
    return res.status(401).json({ error: 'Missing bearer token' });
  }

  let decoded;
  try {
    decoded = await auth.verifyIdToken(match[1]);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const name = String(decoded.name || decoded.email || 'Anonymous').trim().slice(0, 80) || 'Anonymous';
  req.user = {
    uid: decoded.uid,
    name,
    role: ROLES.includes(decoded.role) ? decoded.role : 'member',
  };
  return next();
}

module.exports = { verifyFirebaseToken };
