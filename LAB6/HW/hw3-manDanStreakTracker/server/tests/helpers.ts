import type { DecodedIdToken } from 'firebase-admin/auth';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp, type AppDeps } from '../app';
import { createVerifyFirebaseToken, type TokenVerifier } from '../middleware/auth';
import type { Broadcaster, Logger } from '../types';

export const CDN = 'https://cdn.example/evidence-cdn';

/** Token -> claims. Anything else is rejected like a forged token. */
const TOKENS: Record<string, Partial<DecodedIdToken>> = {
  'fan-token': { uid: 'fan1', name: 'Loyal Fan' },
  'rival-token': { uid: 'rival9', name: 'Rival Fan' },
  'official-token': { uid: 'ref1', name: 'Fourth Official', matchOfficial: true },
};

export const fakeVerifier: TokenVerifier = {
  verifyIdToken: async (token) => {
    const claims = TOKENS[token];
    if (!claims) throw new Error('auth/argument-error');
    return claims as DecodedIdToken;
  },
};

export function recordingBroadcaster() {
  const events: Array<{ channel: string; event: string; data: unknown }> = [];
  const broadcaster: Broadcaster = {
    trigger: async (channel, event, data) => {
      events.push({ channel, event, data });
      return {};
    },
  };
  return { events, broadcaster };
}

export const silentLog: Logger = { info: () => {}, error: () => {} };

export async function startMongo() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('hw3'));
  return async () => {
    await mongoose.disconnect();
    await mongod.stop();
  };
}

export function testApp(over: Partial<AppDeps> = {}) {
  const rec = recordingBroadcaster();
  const app = createApp({
    verifyFirebaseToken: createVerifyFirebaseToken(async () => fakeVerifier),
    broadcaster: rec.broadcaster,
    cdnBaseUrl: CDN,
    log: silentLog,
    ...over,
  });
  return { app, events: rec.events };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
