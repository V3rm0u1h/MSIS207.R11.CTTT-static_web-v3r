// Firebase Admin (modular entry points), configured from process.env only:
//   FIREBASE_PROJECT_ID            required to verify ID tokens
//   FIREBASE_AUTH_EMULATOR_HOST    optional, read by the SDK for local dev
//   GOOGLE_APPLICATION_CREDENTIALS optional service-account file (production)
let cached = null;

export async function getAdminAuth() {
    if (cached) return cached;
    const projectId = process.env.FIREBASE_PROJECT_ID;
    if (!projectId) return null;
    const { applicationDefault, getApps, initializeApp } = await import("firebase-admin/app");
    const { getAuth } = await import("firebase-admin/auth");
    const options = { projectId };
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) options.credential = applicationDefault();
    cached = getAuth(getApps()[0] ?? initializeApp(options));
    return cached;
}
