import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => {
    let authListener: ((u: unknown) => void) | null = null;
    const user = { uid: "u1", email: "a@b.co", displayName: null as string | null };
    return {
        user,
        stop: vi.fn(() => {
            authListener = null;
        }),
        fireAuth: (u: unknown) => authListener?.(u),
        onAuthStateChanged: vi.fn((_auth: unknown, cb: (u: unknown) => void) => {
            authListener = cb;
            return sdk.stop;
        }),
        createUserWithEmailAndPassword: vi.fn(async () => {
            authListener?.(user); // real SDK: fires before updateProfile runs
            return { user };
        }),
        updateProfile: vi.fn(async (u: typeof user, p: { displayName: string }) => {
            u.displayName = p.displayName;
        })
    };
});

vi.mock("firebase/app", () => ({ getApps: () => [], getApp: vi.fn(), initializeApp: vi.fn(() => ({})) }));
vi.mock("firebase/auth", () => ({
    getAuth: vi.fn(() => ({ currentUser: null })),
    connectAuthEmulator: vi.fn(),
    onAuthStateChanged: sdk.onAuthStateChanged,
    createUserWithEmailAndPassword: sdk.createUserWithEmailAndPassword,
    updateProfile: sdk.updateProfile,
    signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn()
}));
vi.mock("./env", () => ({
    readFirebaseConfig: () => ({ apiKey: "k", authDomain: "d", projectId: "demo-x", appId: "a", emulatorHost: undefined })
}));

import { registerWithEmail, subscribeToAuth } from "./firebase";

beforeEach(() => {
    sdk.user.displayName = null;
});

describe("firebase auth module", () => {
    it("re-notifies subscribers after updateProfile so the display name is not stale", async () => {
        const seen: (string | null)[] = [];
        const stop = subscribeToAuth((u) => seen.push((u as { displayName: string | null } | null)?.displayName ?? null));
        await registerWithEmail("Justice Watcher", "a@b.co", "justice2026");
        expect(seen.at(-1)).toBe("Justice Watcher");
        stop();
    });

    it("unsubscribe detaches both the SDK observer and the profile listener", async () => {
        const listener = vi.fn();
        const stop = subscribeToAuth(listener);
        stop();
        expect(sdk.stop).toHaveBeenCalled();
        listener.mockClear();
        await registerWithEmail("X Y", "a@b.co", "justice2026");
        expect(listener).not.toHaveBeenCalledWith(expect.objectContaining({ displayName: "X Y" }));
    });
});
