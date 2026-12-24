import mongoose from 'mongoose';
import { createApp, type AppDeps } from './app';
import { getAdminAuth } from './config/firebaseAdmin';
import { createPusher } from './config/pusher';
import { createStorage } from './config/storage';
import { createMediaRouter } from './routes/media';
import { stderrLogger } from './log';
import { createVerifyFirebaseToken } from './middleware/auth';
import { seedSeason } from './routes/league';

export interface StartOptions {
  uri: string;
  port: number;
}

/** Connects MongoDB, seeds the demo season once and listens on 127.0.0.1. */
export async function start({ uri, port }: StartOptions) {
  await mongoose.connect(uri);
  await mongoose.connection.syncIndexes();
  const seeded = await seedSeason();
  if (seeded) stderrLogger.info(`seeded ${seeded} fixtures of the fictional demo season`);
  const verifyFirebaseToken = createVerifyFirebaseToken(getAdminAuth);
  const storage = createStorage();
  if (!storage) stderrLogger.info('R2/S3 storage not configured: uploads are disabled');
  const media: Pick<AppDeps, 'mediaRouter' | 'verifyMedia'> = storage
    ? { mediaRouter: createMediaRouter({ verifyFirebaseToken, storage }), verifyMedia: (key) => storage.verify(key) }
    : {};
  const app = createApp({
    verifyFirebaseToken,
    broadcaster: createPusher(),
    cdnBaseUrl: storage?.cdnBaseUrl ?? process.env['CDN_BASE_URL'] ?? 'https://cdn.invalid',
    log: stderrLogger,
    ...media,
  });
  const server = app.listen(port, process.env['HOST'] ?? '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  stderrLogger.info(`API on http://127.0.0.1:${port}`);
  return server;
}
