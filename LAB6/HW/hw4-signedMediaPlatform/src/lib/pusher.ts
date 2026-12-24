import Pusher from "pusher-js";
import { z } from "zod";

const PusherEnvSchema = z.object({
    VITE_PUSHER_KEY: z.string().trim().min(1),
    VITE_PUSHER_CLUSTER: z.string().trim().min(1),
    VITE_PUSHER_HOST: z.string().trim().regex(/^[\w.-]+$/).optional(),
    VITE_PUSHER_PORT: z.coerce.number().int().min(1).max(65535).optional()
});

export interface PusherConfig {
    key: string;
    cluster: string;
    host?: string;
    port?: number;
}

// Read by static name so only these values are inlined (see env.ts).
const CLIENT_ENV: Record<string, unknown> = {
    VITE_PUSHER_KEY: import.meta.env.VITE_PUSHER_KEY,
    VITE_PUSHER_CLUSTER: import.meta.env.VITE_PUSHER_CLUSTER,
    VITE_PUSHER_HOST: import.meta.env.VITE_PUSHER_HOST,
    VITE_PUSHER_PORT: import.meta.env.VITE_PUSHER_PORT
};

/** Public Pusher key/cluster from VITE_ env (the app secret stays on the server). */
export function readPusherConfig(env: Record<string, unknown> = CLIENT_ENV): PusherConfig | null {
    const clean = Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v === "" ? undefined : v]));
    const parsed = PusherEnvSchema.safeParse(clean);
    if (!parsed.success) return null;
    const { VITE_PUSHER_KEY: key, VITE_PUSHER_CLUSTER: cluster, VITE_PUSHER_HOST: host, VITE_PUSHER_PORT: port } = parsed.data;
    return host ? { key, cluster, host, port: port ?? 6281 } : { key, cluster };
}

/** A new Pusher connection, or null when realtime is not configured. */
export function createPusherClient(config = readPusherConfig()): Pusher | null {
    if (!config) return null;
    if (config.host) {
        // Local Pusher-protocol server (dev stack): plain ws, no stats beacon.
        return new Pusher(config.key, {
            cluster: config.cluster,
            wsHost: config.host,
            wsPort: config.port ?? 6281,
            forceTLS: false,
            enabledTransports: ["ws"],
            disableStats: true
        });
    }
    return new Pusher(config.key, { cluster: config.cluster });
}
