import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

// Mocked Firebase v10+ modular SDK: records how the app uses it.
const fb = vi.hoisted(() => ({
    listener: null,
    unsubscribe: vi.fn(),
    calls: { initializeApp: 0, getAuth: 0, onAuthStateChanged: 0, emulator: [] },
    popup: vi.fn(),
    signOut: vi.fn(() => Promise.resolve()),
    auth: { currentUser: null }
}));
vi.mock("firebase/app", () => ({
    getApps: () => (fb.calls.initializeApp ? [{}] : []),
    getApp: () => ({}),
    initializeApp: vi.fn((config) => { fb.calls.initializeApp++; fb.config = config; return {}; })
}));
vi.mock("firebase/auth", () => ({
    getAuth: vi.fn(() => { fb.calls.getAuth++; return fb.auth; }),
    connectAuthEmulator: vi.fn((_a, url) => fb.calls.emulator.push(url)),
    GoogleAuthProvider: class GoogleAuthProvider { providerId = "google.com"; },
    signInWithPopup: (...args) => fb.popup(...args),
    signOut: (...args) => fb.signOut(...args),
    onAuthStateChanged: vi.fn((_auth, cb) => { fb.calls.onAuthStateChanged++; fb.listener = cb; return fb.unsubscribe; })
}));

const ENV = {
    VITE_FIREBASE_API_KEY: "test-api-key",
    VITE_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
    VITE_FIREBASE_PROJECT_ID: "demo-project",
    VITE_FIREBASE_APP_ID: "1:2:web:3"
};

async function loadApp(env = ENV) {
    vi.resetModules();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const { AuthProvider } = await import("./AuthProvider");
    const { default: AuthButton } = await import("../components/AuthButton");
    return render(<AuthProvider><AuthButton /></AuthProvider>);
}

beforeEach(() => {
    fb.listener = null;
    fb.calls = { initializeApp: 0, getAuth: 0, onAuthStateChanged: 0, emulator: [] };
    fb.unsubscribe.mockClear();
    fb.popup.mockReset();
    fb.signOut.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("Firebase v10+ modular auth", () => {
    test("initialises once from import.meta.env and subscribes to auth state once", async () => {
        const { unmount } = await loadApp();
        expect(fb.calls.initializeApp).toBe(1);
        expect(fb.config).toEqual({ apiKey: "test-api-key", authDomain: "demo.firebaseapp.com", projectId: "demo-project", appId: "1:2:web:3" });
        expect(fb.calls.onAuthStateChanged).toBe(1);
        expect(fb.calls.emulator).toEqual([]);
        unmount();
        expect(fb.unsubscribe).toHaveBeenCalledTimes(1);
    });

    test("sign in uses signInWithPopup(auth, new GoogleAuthProvider()); state drives the UI", async () => {
        await loadApp();
        act(() => fb.listener(null));
        fb.popup.mockResolvedValue({});
        fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
        expect(fb.popup).toHaveBeenCalledWith(fb.auth, expect.objectContaining({ providerId: "google.com" }));

        act(() => fb.listener({ uid: "u1", displayName: "Lan Nguyen" }));
        expect(screen.getByText("Lan Nguyen")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
        expect(fb.signOut).toHaveBeenCalledWith(fb.auth);
    });

    test("a closed popup is silent; other failures show an alert", async () => {
        await loadApp();
        act(() => fb.listener(null));
        fb.popup.mockRejectedValueOnce(Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" }));
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" })));
        expect(screen.queryByRole("alert")).toBeNull();

        fb.popup.mockRejectedValueOnce(Object.assign(new Error("boom"), { code: "auth/network-request-failed" }));
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" })));
        expect(screen.getByRole("alert").textContent).toMatch(/Sign-in failed/);
    });

    test("auth emulator is used when VITE_FIREBASE_AUTH_EMULATOR_HOST is set", async () => {
        await loadApp({ ...ENV, VITE_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099" });
        expect(fb.calls.emulator).toEqual(["http://127.0.0.1:9099"]);
    });

    test("missing config: no SDK calls, no crash, button hidden", async () => {
        const { container } = await loadApp({ VITE_FIREBASE_API_KEY: "", VITE_FIREBASE_AUTH_DOMAIN: "", VITE_FIREBASE_PROJECT_ID: "" });
        expect(fb.calls.initializeApp).toBe(0);
        expect(fb.calls.onAuthStateChanged).toBe(0);
        expect(container.textContent).toBe("");
    });

    test("source uses only the modular SDK (no compat, no v8 namespace)", () => {
        const files = [];
        const walk = (dir) => readdirSync(dir).forEach((f) => {
            const p = join(dir, f);
            if (statSync(p).isDirectory()) walk(p);
            else if (/\.(js|jsx)$/.test(f) && !/\.test\./.test(f)) files.push(p);
        });
        walk(join(process.cwd(), "src"));
        const offenders = files.filter((f) => /firebase\/compat|firebase\.auth\(|firebase\.initializeApp|from ["']firebase["']/.test(readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "")));
        expect(offenders).toEqual([]);
    });
});
