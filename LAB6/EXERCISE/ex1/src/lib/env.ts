import { z } from "zod";

/**
 * Secret isolation (0.1): the client reads ONLY `VITE_`-prefixed variables,
 * never a hardcoded key. Firebase web config values are public identifiers,
 * not secrets, but they still come from the environment so each deploy
 * (emulator, staging, production) uses its own project.
 * Validated with Zod once; a missing/invalid config disables sign-in instead
 * of crashing the page.
 */
const FirebaseEnvSchema = z.object({
    VITE_FIREBASE_API_KEY: z.string().trim().min(1),
    VITE_FIREBASE_AUTH_DOMAIN: z.string().trim().min(1),
    VITE_FIREBASE_PROJECT_ID: z.string().trim().regex(/^[a-z0-9-]{4,40}$/),
    VITE_FIREBASE_APP_ID: z.string().trim().min(1),
    VITE_FIREBASE_AUTH_EMULATOR_HOST: z.string().trim().regex(/^[\w.-]+:\d{2,5}$/).optional()
});

export interface FirebaseWebConfig {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
    emulatorHost: string | undefined;
}

/** Parses an env object (import.meta.env by default) into a typed config or null. */
export function readFirebaseConfig(env: Record<string, unknown> = import.meta.env): FirebaseWebConfig | null {
    const emulator = env.VITE_FIREBASE_AUTH_EMULATOR_HOST;
    const parsed = FirebaseEnvSchema.safeParse({
        ...env,
        VITE_FIREBASE_AUTH_EMULATOR_HOST: emulator === "" ? undefined : emulator
    });
    if (!parsed.success) return null;
    const v = parsed.data;
    return {
        apiKey: v.VITE_FIREBASE_API_KEY,
        authDomain: v.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: v.VITE_FIREBASE_PROJECT_ID,
        appId: v.VITE_FIREBASE_APP_ID,
        emulatorHost: v.VITE_FIREBASE_AUTH_EMULATOR_HOST
    };
}
