/**
 * Firebase v10+ modular SDK (0.1 "Modernize Auth SDK"): tree-shakeable
 * functional imports. The legacy v8 namespace (`firebase.initializeApp`,
 * `firebase.auth()`) is not used anywhere.
 * Initialised lazily and only once.
 */
import { getApp, getApps, initializeApp } from "firebase/app";
import {
    connectAuthEmulator,
    createUserWithEmailAndPassword,
    getAuth,
    onAuthStateChanged,
    signInWithEmailAndPassword,
    signOut,
    updateProfile,
    type Auth,
    type User
} from "firebase/auth";
import { readFirebaseConfig } from "./env";

let auth: Auth | null = null;

export function getFirebaseAuth(): Auth | null {
    if (auth) return auth;
    const config = readFirebaseConfig();
    if (!config) return null;
    const app = getApps().length > 0 ? getApp() : initializeApp({
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        projectId: config.projectId,
        appId: config.appId
    });
    auth = getAuth(app);
    if (config.emulatorHost) {
        connectAuthEmulator(auth, `http://${config.emulatorHost}`, { disableWarnings: true });
    }
    return auth;
}

function requireAuth(): Auth {
    const instance = getFirebaseAuth();
    if (!instance) throw new Error("Sign-in is not configured for this deployment.");
    return instance;
}

type AuthListener = (user: User | null) => void;
const profileListeners = new Set<AuthListener>();

/**
 * Subscribes to auth state. Returns the unsubscribe function.
 * onAuthStateChanged fires when createUserWithEmailAndPassword resolves, i.e.
 * BEFORE updateProfile() sets the display name, and it does not fire again
 * for profile changes; registerWithEmail therefore re-notifies these
 * listeners once the profile is written.
 */
export function subscribeToAuth(listener: AuthListener): () => void {
    const instance = getFirebaseAuth();
    if (!instance) {
        listener(null);
        return () => {};
    }
    profileListeners.add(listener);
    const stop = onAuthStateChanged(instance, listener);
    return () => {
        profileListeners.delete(listener);
        stop();
    };
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
    const { user } = await signInWithEmailAndPassword(requireAuth(), email, password);
    return user;
}

export async function registerWithEmail(displayName: string, email: string, password: string): Promise<User> {
    const { user } = await createUserWithEmailAndPassword(requireAuth(), email, password);
    await updateProfile(user, { displayName });
    for (const listener of profileListeners) listener(user);
    return user;
}

export function signOutUser(): Promise<void> {
    const instance = getFirebaseAuth();
    return instance ? signOut(instance) : Promise.resolve();
}

/** The current user's ID token, for `Authorization: Bearer` (null when signed out). */
export async function getIdToken(): Promise<string | null> {
    const user = getFirebaseAuth()?.currentUser;
    return user ? user.getIdToken() : null;
}
