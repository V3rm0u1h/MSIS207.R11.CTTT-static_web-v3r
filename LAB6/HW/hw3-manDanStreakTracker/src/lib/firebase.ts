/**
 * Firebase v10+ modular SDK (the legacy v8 namespace is forbidden by
 * AGENTS.md). `auth` is null when this deployment has no Firebase config, so
 * signed-in features are hidden instead of crashing the page.
 */
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import { readFirebaseConfig } from './env';

function createAuth(): Auth | null {
  const config = readFirebaseConfig();
  if (!config) return null;
  const app = getApps().length > 0 ? getApp() : initializeApp({ apiKey: config.apiKey, authDomain: config.authDomain, projectId: config.projectId, appId: config.appId });
  const instance = getAuth(app);
  if (config.emulatorHost) connectAuthEmulator(instance, `http://${config.emulatorHost}`, { disableWarnings: true });
  return instance;
}

export const auth: Auth | null = createAuth();

export function subscribeToAuth(listener: (user: User | null) => void): () => void {
  if (!auth) {
    listener(null);
    return () => {};
  }
  return onAuthStateChanged(auth, listener);
}

function requireAuth(): Auth {
  if (!auth) throw new Error('Sign-in is not configured for this deployment.');
  return auth;
}

export async function signIn(email: string, password: string): Promise<User> {
  return (await signInWithEmailAndPassword(requireAuth(), email, password)).user;
}

export async function register(displayName: string, email: string, password: string): Promise<User> {
  const { user } = await createUserWithEmailAndPassword(requireAuth(), email, password);
  await updateProfile(user, { displayName });
  // The ID token minted before updateProfile has no `name` claim; refresh it.
  await user.getIdToken(true);
  return user;
}

export const signOutUser = (): Promise<void> => (auth ? signOut(auth) : Promise.resolve());
