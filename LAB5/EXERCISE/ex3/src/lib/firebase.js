// Firebase v10+ modular SDK (replaces the v8 `firebase.initializeApp` /
// `firebase.auth()` namespace). Config values come only from Vite env vars.
import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";

const env = import.meta.env;

const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID
};

const present = (v) => typeof v === "string" && v.trim() !== "";
export const isFirebaseConfigured =
    present(firebaseConfig.apiKey) && present(firebaseConfig.authDomain) && present(firebaseConfig.projectId);

let authInstance = null;

// Lazily initialised once; repeated calls (HMR, StrictMode) reuse the same app.
export function getFirebaseAuth() {
    if (!isFirebaseConfigured) return null;
    if (authInstance) return authInstance;

    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(app);

    const emulatorHost = env.VITE_FIREBASE_AUTH_EMULATOR_HOST;
    if (present(emulatorHost)) {
        connectAuthEmulator(authInstance, `http://${emulatorHost}`, { disableWarnings: true });
    }
    return authInstance;
}

export function signInWithGoogle() {
    const auth = getFirebaseAuth();
    if (!auth) return Promise.reject(new Error("Firebase is not configured"));
    return signInWithPopup(auth, new GoogleAuthProvider());
}

export function signOutUser() {
    const auth = getFirebaseAuth();
    return auth ? signOut(auth) : Promise.resolve();
}
