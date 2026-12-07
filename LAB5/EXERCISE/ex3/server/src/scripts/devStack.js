// Full local Sprint 3 stack, no cloud keys:
//   - MongoDB single-node replica set (change streams)
//   - local Pusher-protocol server on :6001 (WebSocket + HTTP events API)
//   - API on :4200 with Firebase Admin pointed at the Auth Emulator (:9099)
// Start the emulator separately: `npm run emulators` (in the frontend folder).
// Only demo values are set here; nothing secret.
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { createLocalPusher } = require('../dev/localPusher');

const DEV_ENV = {
  NODE_ENV: 'development',
  PORT: process.env.PORT || '4200',
  FIREBASE_PROJECT_ID: 'demo-ex3',
  FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099',
  PUSHER_APP_ID: 'local',
  PUSHER_KEY: 'local-key',
  PUSHER_SECRET: 'local-secret',
  PUSHER_CLUSTER: 'local',
  PUSHER_HOST: '127.0.0.1',
  PUSHER_PORT: process.env.LOCAL_PUSHER_PORT || '6001',
  PUSHER_USE_TLS: 'false',
  // The e2e posts 10 user messages + 1 agent message inside one minute; the
  // production default (10/min, see llms.txt) is covered by rateLimit.test.js.
  RATE_LIMIT_MESSAGES_PER_MIN: process.env.RATE_LIMIT_MESSAGES_PER_MIN || '30',
};

(async () => {
  Object.assign(process.env, DEV_ENV);
  const pusher = createLocalPusher({ port: Number(DEV_ENV.PUSHER_PORT) });
  await pusher.listen();
  console.log(`Local Pusher server on ws://127.0.0.1:${DEV_ENV.PUSHER_PORT} (stats: /stats)`);

  const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const { start } = require('../server'); // after env is set
  const { seedReels } = require('./seedReels');
  await start({ uri: mongod.getUri('agentic_workspace'), port: DEV_ENV.PORT });
  await seedReels();
  console.log(`Dev stack ready: API :${DEV_ENV.PORT}, Auth Emulator ${DEV_ENV.FIREBASE_AUTH_EMULATOR_HOST}`);
})().catch((err) => {
  console.error('dev:stack failed:', err.message);
  process.exit(1);
});
