// Local stack without cloud keys (demo values only, nothing secret):
//   - in-memory MongoDB seeded with the fictional season
//   - local Pusher-protocol server on :6241
//   - API on :4241 with Firebase Admin pointed at the Auth Emulator (:9241)
// Start the emulator separately: `npm run emulators`.
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createLocalPusher } from '../dev/localPusher';
import { stderrLogger } from '../log';

const PUSHER_PORT = process.env['LOCAL_PUSHER_PORT'] ?? '6241';
Object.assign(process.env, {
  NODE_ENV: 'development',
  PORT: process.env['PORT'] ?? '4241',
  FIREBASE_PROJECT_ID: 'demo-lab6-hw3',
  FIREBASE_AUTH_EMULATOR_HOST: process.env['FIREBASE_AUTH_EMULATOR_HOST'] ?? '127.0.0.1:9241',
  PUSHER_APP_ID: 'local',
  PUSHER_KEY: 'local-key',
  PUSHER_SECRET: 'local-secret',
  PUSHER_CLUSTER: 'local',
  PUSHER_HOST: '127.0.0.1',
  PUSHER_PORT,
  PUSHER_USE_TLS: 'false',
});

try {
  const pusher = createLocalPusher({ port: Number(PUSHER_PORT), log: (m) => stderrLogger.info(`[pusher] ${m}`) });
  await pusher.listen();
  stderrLogger.info(`local Pusher on ws://127.0.0.1:${PUSHER_PORT} (stats: /stats)`);
  const mongod = await MongoMemoryServer.create();
  const { start } = await import('../server');
  await start({ uri: mongod.getUri('hw3'), port: Number(process.env['PORT']) });
} catch (err) {
  stderrLogger.error(`dev:stack failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
