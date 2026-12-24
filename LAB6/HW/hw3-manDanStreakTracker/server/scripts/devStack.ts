// Local stack without cloud keys (demo values only, nothing secret):
//   - in-memory MongoDB seeded with the fictional season
//   - local Pusher-protocol server on :6241
//   - local R2/S3-compatible object store + CDN on :7241 (presigned PUT, public GET)
//   - local Sentry ingest on :8241 (envelopes kept in memory, GET /_envelopes)
//   - API on :4241 with Firebase Admin pointed at the Auth Emulator (:9241)
// Start the emulator separately: `npm run emulators`.
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createLocalObjectStore } from '../dev/localObjectStore';
import { createLocalPusher } from '../dev/localPusher';
import { createLocalSentry } from '../dev/localSentry';
import { stderrLogger } from '../log';

const PUSHER_PORT = process.env['LOCAL_PUSHER_PORT'] ?? '6241';
const STORE_PORT = process.env['LOCAL_STORE_PORT'] ?? '7241';
const SENTRY_PORT = process.env['LOCAL_SENTRY_PORT'] ?? '8241';
const WEB_ORIGINS = ['http://localhost:5241', 'http://127.0.0.1:5241'];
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
  // Local R2 stand-in (demo credentials, not secrets).
  R2_ENDPOINT: `http://127.0.0.1:${STORE_PORT}`,
  R2_BUCKET: 'evidence-cdn',
  R2_ACCESS_KEY_ID: 'local-access-key',
  R2_SECRET_ACCESS_KEY: 'local-secret-key',
  CDN_BASE_URL: `http://127.0.0.1:${STORE_PORT}/evidence-cdn`,
});

try {
  const pusher = createLocalPusher({ port: Number(PUSHER_PORT), log: (m) => stderrLogger.info(`[pusher] ${m}`) });
  await pusher.listen();
  stderrLogger.info(`local Pusher on ws://127.0.0.1:${PUSHER_PORT} (stats: /stats)`);
  const store = createLocalObjectStore({
    port: Number(STORE_PORT),
    bucket: 'evidence-cdn',
    credentials: { accessKeyId: 'local-access-key', secretAccessKey: 'local-secret-key' },
    allowedOrigins: WEB_ORIGINS,
    log: (m) => stderrLogger.info(`[store] ${m}`),
  });
  await store.listen();
  stderrLogger.info(`local object store on http://127.0.0.1:${STORE_PORT}/evidence-cdn (stats: /_stats)`);
  const sentry = createLocalSentry({ port: Number(SENTRY_PORT) });
  await sentry.listen();
  stderrLogger.info(`local Sentry ingest on http://127.0.0.1:${SENTRY_PORT} (GET /_envelopes)`);
  const mongod = await MongoMemoryServer.create();
  const { start } = await import('../server');
  await start({ uri: mongod.getUri('hw3'), port: Number(process.env['PORT']) });
} catch (err) {
  stderrLogger.error(`dev:stack failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
