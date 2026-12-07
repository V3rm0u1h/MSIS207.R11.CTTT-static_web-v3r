// Local development without installing MongoDB: starts a throwaway in-memory
// mongod, seeds the demo reels, then runs the API against it.
require('dotenv').config();
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { start } = require('../server');
const { seedReels } = require('./seedReels');

(async () => {
  // Single-node replica set: change streams need one.
  const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  // mongodb-memory-server kills its child mongod when this process exits.
  await start({ uri: mongod.getUri('handcam_reels') });
  await seedReels();
  console.log('In-memory MongoDB replica set ready, demo reels seeded (data resets on exit).');
})().catch((err) => {
  console.error('dev:memory failed:', err.message);
  process.exit(1);
});
