import type { TokenVerifier } from '../middleware/auth';

// Firebase Admin (modular entry points), configured from process.env only:
//   FIREBASE_PROJECT_ID            required to verify ID tokens
//   FIREBASE_AUTH_EMULATOR_HOST    optional, read by the SDK for local dev
//   GOOGLE_APPLICATION_CREDENTIALS optional service-account file (production)
let cached: TokenVerifier | null = null;

export async function getAdminAuth(): Promise<TokenVerifier | null> {
  if (cached) return cached;
  const projectId = process.env['FIREBASE_PROJECT_ID'];
  if (!projectId) return null;
  const { applicationDefault, getApps, initializeApp } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  const app =
    getApps()[0] ??
    initializeApp(process.env['GOOGLE_APPLICATION_CREDENTIALS'] ? { projectId, credential: applicationDefault() } : { projectId });
  cached = getAuth(app);
  return cached;
}
