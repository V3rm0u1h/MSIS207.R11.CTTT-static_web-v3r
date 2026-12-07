import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured, signInWithGoogle, signOutUser } from "../lib/firebase";

const AuthContext = createContext(null);
AuthContext.displayName = "AuthContext";

const IGNORED_ERRORS = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request"]);

const toUser = (fbUser) =>
    fbUser ? { uid: fbUser.uid, name: fbUser.displayName || fbUser.email || "Anonymous" } : null;

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [status, setStatus] = useState(isFirebaseConfigured ? "loading" : "unconfigured");
    const [error, setError] = useState(null);

    // Single subscription for the app's lifetime; unsubscribed on unmount.
    useEffect(() => {
        const auth = getFirebaseAuth();
        if (!auth) return undefined;
        return onAuthStateChanged(auth, (fbUser) => {
            setUser(toUser(fbUser));
            setStatus(fbUser ? "signed-in" : "signed-out");
        });
    }, []);

    const signIn = useCallback(async () => {
        setError(null);
        try {
            await signInWithGoogle();
        } catch (err) {
            if (!IGNORED_ERRORS.has(err?.code)) setError("Sign-in failed. Please try again.");
        }
    }, []);

    const signOut = useCallback(async () => {
        setError(null);
        try {
            await signOutUser();
        } catch {
            setError("Sign-out failed. Please try again.");
        }
    }, []);

    // Fresh ID token on demand; never stored in state or localStorage.
    const getIdToken = useCallback(async () => {
        const current = getFirebaseAuth()?.currentUser;
        return current ? current.getIdToken() : null;
    }, []);

    const value = useMemo(
        () => ({ user, status, error, signIn, signOut, getIdToken }),
        [user, status, error, signIn, signOut, getIdToken]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const value = useContext(AuthContext);
    if (value === null) throw new Error("useAuth must be used within <AuthProvider>");
    return value;
}
