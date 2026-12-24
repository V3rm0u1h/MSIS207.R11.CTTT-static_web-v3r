import { z } from 'zod';

/**
 * The client reads ONLY `VITE_`-prefixed variables, each by its full static
 * name so Vite inlines exactly these values (never the whole import.meta.env).
 * Firebase web config and the Pusher key are public identifiers; every
 * secret stays on the server.
 */
const readRaw = (): Record<string, unknown> => ({
  VITE_DATA_SOURCE: import.meta.env.VITE_DATA_SOURCE,
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
  VITE_FIREBASE_AUTH_EMULATOR_HOST: import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
  VITE_PUSHER_KEY: import.meta.env.VITE_PUSHER_KEY,
  VITE_PUSHER_CLUSTER: import.meta.env.VITE_PUSHER_CLUSTER,
  VITE_PUSHER_HOST: import.meta.env.VITE_PUSHER_HOST,
  VITE_PUSHER_PORT: import.meta.env.VITE_PUSHER_PORT,
  VITE_SENTRY_DSN: import.meta.env.VITE_SENTRY_DSN,
  VITE_SENTRY_ENVIRONMENT: import.meta.env.VITE_SENTRY_ENVIRONMENT,
  VITE_SENTRY_RELEASE: import.meta.env.VITE_SENTRY_RELEASE,
  VITE_SENTRY_TRACES_SAMPLE_RATE: import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE,
  VITE_SENTRY_MATCHDAY_TRACES_SAMPLE_RATE: import.meta.env.VITE_SENTRY_MATCHDAY_TRACES_SAMPLE_RATE,
});

/** Empty strings mean "unset" so a blank line in .env never half-configures a service. */
export function cleanEnv(raw: Record<string, unknown> = readRaw()): Record<string, unknown> {
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? undefined : v]));
}

const DataSourceSchema = z.enum(['api', 'static']).default('api');
/** `static`: no backend (GitHub Pages demo). The table comes from the bundled fictional season. */
export const dataSource = (raw = readRaw()) => DataSourceSchema.catch('api').parse(cleanEnv(raw)['VITE_DATA_SOURCE']);

const FirebaseEnvSchema = z.object({
  VITE_FIREBASE_API_KEY: z.string().trim().min(1),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().trim().min(1),
  VITE_FIREBASE_PROJECT_ID: z.string().trim().regex(/^[a-z0-9-]{4,40}$/),
  VITE_FIREBASE_APP_ID: z.string().trim().min(1),
  VITE_FIREBASE_AUTH_EMULATOR_HOST: z.string().trim().regex(/^[\w.-]+:\d{2,5}$/).optional(),
});
export type FirebaseWebConfig = { apiKey: string; authDomain: string; projectId: string; appId: string; emulatorHost?: string };

export function readFirebaseConfig(raw = readRaw()): FirebaseWebConfig | null {
  const parsed = FirebaseEnvSchema.safeParse(cleanEnv(raw));
  if (!parsed.success) return null;
  const v = parsed.data;
  return {
    apiKey: v.VITE_FIREBASE_API_KEY,
    authDomain: v.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: v.VITE_FIREBASE_PROJECT_ID,
    appId: v.VITE_FIREBASE_APP_ID,
    ...(v.VITE_FIREBASE_AUTH_EMULATOR_HOST ? { emulatorHost: v.VITE_FIREBASE_AUTH_EMULATOR_HOST } : {}),
  };
}

const PusherEnvSchema = z.object({
  VITE_PUSHER_KEY: z.string().trim().min(1),
  VITE_PUSHER_CLUSTER: z.string().trim().min(1),
  VITE_PUSHER_HOST: z.string().trim().regex(/^[\w.-]+$/).optional(),
  VITE_PUSHER_PORT: z.coerce.number().int().min(1).max(65535).optional(),
});
export type PusherConfig = { key: string; cluster: string; host?: string; port?: number };

export function readPusherConfig(raw = readRaw()): PusherConfig | null {
  const parsed = PusherEnvSchema.safeParse(cleanEnv(raw));
  if (!parsed.success) return null;
  const { VITE_PUSHER_KEY: key, VITE_PUSHER_CLUSTER: cluster, VITE_PUSHER_HOST: host, VITE_PUSHER_PORT: port } = parsed.data;
  return host ? { key, cluster, host, port: port ?? 6241 } : { key, cluster };
}

const Rate = z.coerce.number().min(0).max(1);
const SentryEnvSchema = z.object({
  VITE_SENTRY_DSN: z.url({ protocol: /^https?$/ }),
  VITE_SENTRY_ENVIRONMENT: z.string().trim().min(1).max(64).default('development'),
  VITE_SENTRY_RELEASE: z.string().trim().min(1).max(200).optional(),
  VITE_SENTRY_TRACES_SAMPLE_RATE: Rate.default(0.2),
  VITE_SENTRY_MATCHDAY_TRACES_SAMPLE_RATE: Rate.default(0.05),
});
export type SentryConfig = {
  dsn: string;
  environment: string;
  release?: string;
  tracesSampleRate: number;
  matchdayTracesSampleRate: number;
};

/** Sentry is off (null) without a valid DSN; a bad sample rate disables it rather than guessing. */
export function readSentryConfig(raw = readRaw()): SentryConfig | null {
  const parsed = SentryEnvSchema.safeParse(cleanEnv(raw));
  if (!parsed.success) return null;
  const v = parsed.data;
  return {
    dsn: v.VITE_SENTRY_DSN,
    environment: v.VITE_SENTRY_ENVIRONMENT,
    ...(v.VITE_SENTRY_RELEASE ? { release: v.VITE_SENTRY_RELEASE } : {}),
    tracesSampleRate: v.VITE_SENTRY_TRACES_SAMPLE_RATE,
    matchdayTracesSampleRate: v.VITE_SENTRY_MATCHDAY_TRACES_SAMPLE_RATE,
  };
}
