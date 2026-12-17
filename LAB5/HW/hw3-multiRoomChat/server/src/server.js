require('dotenv').config();
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { createPusher, missingPusherEnv } = require('./config/pusher');
const { startChangeStream } = require('./changeStream');

// Production refuses to start half-configured: a chat whose messages are
// never broadcast, or whose tokens are never verified, must fail loudly.
function assertProductionEnv(env = process.env) {
  if (env.NODE_ENV !== 'production') return;
  const missing = ['MONGODB_URI', 'FIREBASE_PROJECT_ID', ...missingPusherEnv(env)].filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing required env in production: ${missing.join(', ')}`);
  if (env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('FIREBASE_AUTH_EMULATOR_HOST must not be set in production');
}

async function start({ uri = process.env.MONGODB_URI, port = process.env.PORT || 4193, application = app } = {}) {
  assertProductionEnv();
  await connectDB(uri);
  const server = await new Promise((resolve, reject) => {
    const srv = application.listen(port);
    srv.once('listening', () => resolve(srv));
    srv.once('error', reject);
  });
  console.log(`API listening on http://localhost:${port}`);

  const pusher = createPusher();
  const broadcaster = pusher ? startChangeStream(pusher) : null;
  if (broadcaster) console.log('Scoped change stream broadcasting room inserts to Pusher.');
  else console.warn(`[config] ${missingPusherEnv().join(', ')} not set: realtime broadcasting disabled`);
  if (!process.env.FIREBASE_PROJECT_ID) console.warn('[config] FIREBASE_PROJECT_ID not set: message routes answer 503');

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close();
    await broadcaster?.stop();
    await disconnectDB();
    process.exit(0);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  return { server, broadcaster };
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start API:', err.message);
    process.exit(1);
  });
}

module.exports = { start, assertProductionEnv };
