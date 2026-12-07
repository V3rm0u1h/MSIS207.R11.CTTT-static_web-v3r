require('dotenv').config();
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');

async function start({ uri = process.env.MONGODB_URI, port = process.env.PORT || 4000 } = {}) {
  await connectDB(uri);
  const server = app.listen(port, () => {
    console.log(`API listening on http://localhost:${port}`);
  });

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
