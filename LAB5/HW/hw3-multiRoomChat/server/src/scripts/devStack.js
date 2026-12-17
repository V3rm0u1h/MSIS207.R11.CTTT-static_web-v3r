// Full local stack without cloud keys (continued from ex3):
//   - MongoDB single-node replica set (change streams need one)
//   - local Pusher-protocol server on :6003 (WebSocket + HTTP events API)
//   - API on :4193, Firebase Admin pointed at the Auth Emulator (:9099)
// Start the emulator separately: `npm run emulators` in the client folder.
// Demo values only; nothing here is a secret.
// Set SERVE_CLIENT=true (after `npm run build:stack`) to serve the built SPA
// from the API, exactly like the production deploy.
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { createLocalPusher } = require('../dev/localPusher');

const DEV_ENV = {
  NODE_ENV: 'development',
  PORT: process.env.PORT || '4193',
  FIREBASE_PROJECT_ID: 'demo-hw3',
  FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099',
  PUSHER_APP_ID: 'local',
  PUSHER_KEY: 'local-key',
  PUSHER_SECRET: 'local-secret',
  PUSHER_CLUSTER: 'local',
  PUSHER_HOST: '127.0.0.1',
  PUSHER_PORT: process.env.LOCAL_PUSHER_PORT || '6003',
  PUSHER_USE_TLS: 'false',
  // Values the client was built with; the CSP is derived from them.
  VITE_PUSHER_HOST: '127.0.0.1',
  VITE_PUSHER_PORT: process.env.LOCAL_PUSHER_PORT || '6003',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-hw3.firebaseapp.com',
  VITE_FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
};

(async () => {
  Object.assign(process.env, DEV_ENV);
  const pusher = createLocalPusher({ port: Number(DEV_ENV.PUSHER_PORT) });
  await pusher.listen();
  console.log(`Local Pusher server on ws://127.0.0.1:${DEV_ENV.PUSHER_PORT} (stats: /stats)`);

  const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const { start } = require('../server'); // after env is set
  const { createApp } = require('../app');
  await start({ uri: mongod.getUri('hw3_chat'), port: DEV_ENV.PORT, application: createApp() });
  console.log(`Dev stack ready: API :${DEV_ENV.PORT}, Auth Emulator ${DEV_ENV.FIREBASE_AUTH_EMULATOR_HOST}`);
})().catch((err) => {
  console.error('dev:stack failed:', err.message);
  process.exit(1);
});
