require('dotenv').config();
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');

const OPTIONAL_ENV = {
  FIREBASE_PROJECT_ID: 'message routes will answer 503 (token verification disabled)',
};

function reportMissingEnv() {
  for (const [name, effect] of Object.entries(OPTIONAL_ENV)) {
    if (!process.env[name]) console.warn(`[config] ${name} is not set: ${effect}`);
  }
}

async function start({ uri = process.env.MONGODB_URI, port = process.env.PORT || 4000 } = {}) {
  reportMissingEnv();
  await connectDB(uri);
  // Resolve only once the port is really bound; EADDRINUSE etc. reject.
  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(port);
    srv.once('listening', () => resolve(srv));
    srv.once('error', reject);
  });
  console.log(`API listening on http://localhost:${port}`);

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  return server;
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start API:', err.message);
    process.exit(1);
  });
}

module.exports = { start };
