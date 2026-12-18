import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import { subscribeToAuth } from "../lib/firebase";

export interface SessionUser {
    uid: string;
    displayName: string;
    email: string;
}

export type AuthStatus = "loading" | "signed-in" | "signed-out";

export interface AuthState {
    status: AuthStatus;
    user: SessionUser | null;
}

const AuthContext = createContext<AuthState | null>(null);

function toSessionUser(user: User): SessionUser {
    const email = user.email ?? "";
    return {
        uid: user.uid,
        email,
        displayName: user.displayName?.trim() || email.split("@")[0] || "Member"
    };
}

/**
 * Auth hygiene (0.1 "Kill Keystroke Auth Loops"): the legacy code ran
 * `useEffect(() => auth.onAuthStateChanged(...), [user, username])`, so every
 * keystroke in the username field re-subscribed a Firebase listener (and never
 * unsubscribed the previous one). Here the observer is attached exactly once
 * per provider mount, and the returned unsubscribe runs on unmount. Form state
 * lives in AuthDialog and never reaches this effect.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
    const [state, setState] = useState<AuthState>({ status: "loading", user: null });

    useEffect(() => {
        const unsubscribe = subscribeToAuth((user) => {
            setState(user ? { status: "signed-in", user: toSessionUser(user) } : { status: "signed-out", user: null });
        });
        return unsubscribe;
    }, []);

    const value = useMemo(() => state, [state]);
    return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
    const ctx = use(AuthContext);
    if (!ctx) throw new TypeError("useAuth must be used inside <AuthProvider>");
    return ctx;
}
