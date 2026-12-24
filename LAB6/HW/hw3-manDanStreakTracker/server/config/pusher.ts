import Pusher from 'pusher';
import type { Broadcaster } from '../types';

const REQUIRED = ['PUSHER_APP_ID', 'PUSHER_KEY', 'PUSHER_SECRET', 'PUSHER_CLUSTER'] as const;

/** Server Pusher client from env; null (no broadcasting) when any value is missing. */
export function createPusher(env: NodeJS.ProcessEnv = process.env): Broadcaster | null {
  const [appId, key, secret, cluster] = REQUIRED.map((name) => env[name]);
  if (!appId || !key || !secret || !cluster) return null;
  const host = env['PUSHER_HOST'];
  if (host) {
    return new Pusher({ appId, key, secret, cluster, host, useTLS: env['PUSHER_USE_TLS'] === 'true', ...(env['PUSHER_PORT'] ? { port: env['PUSHER_PORT'] } : {}) });
  }
  return new Pusher({ appId, key, secret, cluster, useTLS: true });
}
