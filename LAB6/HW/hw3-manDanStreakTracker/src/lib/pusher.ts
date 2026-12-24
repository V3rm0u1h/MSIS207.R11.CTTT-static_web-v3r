import Pusher from 'pusher-js';
import { readPusherConfig, type PusherConfig } from './env';

/** A new Pusher connection, or null when realtime is not configured. */
export function createPusherClient(config: PusherConfig | null = readPusherConfig()): Pusher | null {
  if (!config) return null;
  if (config.host) {
    // Local Pusher-protocol server (dev stack / CI): plain ws, no stats beacon.
    return new Pusher(config.key, {
      cluster: config.cluster,
      wsHost: config.host,
      wsPort: config.port ?? 6241,
      forceTLS: false,
      enabledTransports: ['ws'],
      disableStats: true,
    });
  }
  return new Pusher(config.key, { cluster: config.cluster });
}
