// Local development without installing MongoDB: starts a throwaway in-memory
// mongod, seeds the demo reels, then runs the API against it.
require('dotenv').config();
const { MongoMemoryServer } = require('mongodb-memory-server');
const { start } = require('../server');
const { seedReels } = require('./seedReels');

(async () => {
  const mongod = await MongoMemoryServer.create();
  // mongodb-memory-server kills its child mongod when this process exits.
  await start({ uri: mongod.getUri('telemetry_reels') });
  await seedReels();
  console.log('In-memory MongoDB ready, demo reels seeded (data resets on exit).');
})().catch((err) => {
  console.error('dev:memory failed:', err.message);
  process.exit(1);
});
