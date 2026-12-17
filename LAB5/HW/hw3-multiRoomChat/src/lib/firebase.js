// Firebase v10+ modular SDK (slide 26): tree-shakable functional imports,
// no v8 `firebase.initializeApp` / `firebase.auth()` namespace. Config comes
// only from Vite env vars. Initialised lazily so a missing config never
// crashes the page (the UI shows "sign-in unavailable" instead).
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
export const isFirebaseConfigured = present(firebaseConfig.apiKey) && present(firebaseConfig.authDomain) && present(firebaseConfig.projectId);

export const googleProvider = new GoogleAuthProvider();
let auth = null;

export function getFirebaseAuth() {
    if (!isFirebaseConfigured) return null;
    if (auth) return auth;
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    auth = getAuth(app);
    if (present(env.VITE_FIREBASE_AUTH_EMULATOR_HOST)) {
        connectAuthEmulator(auth, `http://${env.VITE_FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
    }
    return auth;
}

export function signInWithGoogle() {
    const instance = getFirebaseAuth();
    if (!instance) return Promise.reject(new Error("Firebase is not configured"));
    return signInWithPopup(instance, googleProvider);
}

export function signOutUser() {
    const instance = getFirebaseAuth();
    return instance ? signOut(instance) : Promise.resolve();
}
