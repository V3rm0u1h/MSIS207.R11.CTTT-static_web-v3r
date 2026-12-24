import mongoose from 'mongoose';
import { createApp, type AppDeps } from './app';
import { getAdminAuth } from './config/firebaseAdmin';
import { createPusher } from './config/pusher';
import { stderrLogger } from './log';
import { createVerifyFirebaseToken } from './middleware/auth';
import { seedSeason } from './routes/league';

export interface StartOptions {
  uri: string;
  port: number;
  extra?: Pick<AppDeps, 'mediaRouter' | 'verifyMedia'>;
}

/** Connects MongoDB, seeds the demo season once and listens on 127.0.0.1. */
export async function start({ uri, port, extra = {} }: StartOptions) {
  await mongoose.connect(uri);
  await mongoose.connection.syncIndexes();
  const seeded = await seedSeason();
  if (seeded) stderrLogger.info(`seeded ${seeded} fixtures of the fictional demo season`);
  const app = createApp({
    verifyFirebaseToken: createVerifyFirebaseToken(getAdminAuth),
    broadcaster: createPusher(),
    cdnBaseUrl: process.env['CDN_BASE_URL'] ?? 'http://127.0.0.1:7241/evidence',
    log: stderrLogger,
    ...extra,
  });
  const server = app.listen(port, process.env['HOST'] ?? '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  stderrLogger.info(`API on http://127.0.0.1:${port}`);
  return server;
}
