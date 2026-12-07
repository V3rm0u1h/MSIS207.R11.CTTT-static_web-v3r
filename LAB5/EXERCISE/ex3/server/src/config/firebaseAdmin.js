// Firebase Admin SDK (modular entry points). Runtime settings come from
// process.env only:
//   FIREBASE_PROJECT_ID             required to verify ID tokens
//   GOOGLE_APPLICATION_CREDENTIALS  optional service-account file
//   FIREBASE_AUTH_EMULATOR_HOST     optional, read by the SDK for local dev
//
// The SDK is required lazily: it is only loaded when auth is configured, which
// keeps start-up light and avoids loading its ESM-only deps where unused.

let auth = null;

function getAdminAuth() {
  if (auth) return auth;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) return null;

  const { applicationDefault, getApps, initializeApp } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');

  const options = { projectId };
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) options.credential = applicationDefault();
  const app = getApps()[0] || initializeApp(options);
  auth = getAuth(app);
  return auth;
}

module.exports = { getAdminAuth };
