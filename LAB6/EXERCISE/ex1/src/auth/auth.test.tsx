import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";

const fb = vi.hoisted(() => {
    const unsubscribe = vi.fn();
    let listener: ((user: User | null) => void) | null = null;
    return {
        unsubscribe,
        emit: (user: User | null) => listener?.(user),
        subscribeToAuth: vi.fn((cb: (user: User | null) => void) => {
            listener = cb;
            return unsubscribe;
        }),
        signInWithEmail: vi.fn(),
        registerWithEmail: vi.fn(),
        signOutUser: vi.fn(async () => {})
    };
});

vi.mock("../lib/firebase", () => ({
    subscribeToAuth: fb.subscribeToAuth,
    signInWithEmail: fb.signInWithEmail,
    registerWithEmail: fb.registerWithEmail,
    signOutUser: fb.signOutUser,
    getIdToken: vi.fn(async () => null)
}));

vi.mock("../lib/api", async (orig) => ({ ...(await orig<typeof import("../lib/api")>()), fetchPosts: vi.fn(async () => []), createPost: vi.fn() }));
vi.mock("../lib/pusher", () => ({ createPusherClient: () => null }));

import { App } from "../App";
import { AuthProvider } from "./AuthProvider";

function renderApp() {
    return render(
        <AuthProvider>
            <App />
        </AuthProvider>
    );
}

async function openDialog(mode: "Sign in" | "Create account") {
    const user = userEvent.setup();
    act(() => fb.emit(null));
    await user.click(screen.getByRole("button", { name: mode }));
    return { user, dialog: screen.getByRole("dialog") };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe("auth hygiene: onAuthStateChanged subscription", () => {
    it("subscribes once and does not re-subscribe while the user types", async () => {
        renderApp();
        expect(fb.subscribeToAuth).toHaveBeenCalledTimes(1);
        const { user, dialog } = await openDialog("Create account");
        await user.type(within(dialog).getByLabelText("Display name"), "Himass fan");
        await user.type(within(dialog).getByLabelText("Email"), "fan@example.com");
        expect(fb.subscribeToAuth).toHaveBeenCalledTimes(1);
        expect(fb.unsubscribe).not.toHaveBeenCalled();
    });

    it("does not re-subscribe when auth state itself changes", () => {
        renderApp();
        act(() => fb.emit({ uid: "u1", email: "a@b.co", displayName: "Ana" } as User));
        act(() => fb.emit(null));
        expect(fb.subscribeToAuth).toHaveBeenCalledTimes(1);
    });

    it("unsubscribes on unmount (StrictMode double-mount leaves exactly one live listener)", () => {
        const { unmount } = render(
            <StrictMode>
                <AuthProvider>
                    <App />
                </AuthProvider>
            </StrictMode>
        );
        const live = fb.subscribeToAuth.mock.calls.length - fb.unsubscribe.mock.calls.length;
        expect(live).toBe(1);
        unmount();
        expect(fb.unsubscribe.mock.calls.length).toBe(fb.subscribeToAuth.mock.calls.length);
    });

    it("shows a loading status until Firebase reports, then the signed-in name", () => {
        renderApp();
        expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("status")).toHaveTextContent("Checking session");
        act(() => fb.emit({ uid: "u1", email: "ana@example.com", displayName: null } as User));
        expect(screen.getByText("ana")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    });
});

describe("native accessible <dialog>", () => {
    it("opens as a modal named by its heading, with every input labelled", async () => {
        renderApp();
        const { dialog } = await openDialog("Create account");
        expect(dialog).toHaveAttribute("open");
        expect(dialog).toHaveAccessibleName("Create an account");
        const inputs = dialog.querySelectorAll("input");
        expect(inputs).toHaveLength(4);
        for (const input of inputs) {
            expect(input.labels?.length).toBe(1);
            expect(input).toHaveAccessibleName();
        }
        const ids = [...inputs].map((i) => i.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it("submits with Enter through the form's onSubmit and normalizes the email", async () => {
        fb.signInWithEmail.mockResolvedValue({});
        renderApp();
        const { user, dialog } = await openDialog("Sign in");
        await user.type(within(dialog).getByLabelText("Email"), "  Fan@Example.COM ");
        await user.type(within(dialog).getByLabelText("Password"), "secret-pass{Enter}");
        expect(fb.signInWithEmail).toHaveBeenCalledWith("fan@example.com", "secret-pass");
        expect(dialog).not.toHaveAttribute("open");
    });

    it("blocks invalid input with Zod messages linked by aria-describedby and focuses the first bad field", async () => {
        renderApp();
        const { user, dialog } = await openDialog("Create account");
        await user.type(within(dialog).getByLabelText("Display name"), "H");
        await user.type(within(dialog).getByLabelText("Email"), "not-an-email");
        await user.type(within(dialog).getByLabelText("Password"), "abcdefgh");
        await user.type(within(dialog).getByLabelText("Confirm password"), "abcdefgx");
        await user.click(within(dialog).getByRole("button", { name: "Create an account" }));

        expect(fb.registerWithEmail).not.toHaveBeenCalled();
        const name = within(dialog).getByLabelText("Display name");
        expect(name).toHaveAttribute("aria-invalid", "true");
        expect(name).toHaveAccessibleDescription("Use at least 2 characters");
        expect(within(dialog).getByLabelText("Email")).toHaveAccessibleDescription("Enter a valid email address");
        expect(within(dialog).getByLabelText("Password")).toHaveAccessibleDescription("Include at least one number");
        expect(within(dialog).getByLabelText("Confirm password")).toHaveAccessibleDescription("Passwords do not match");
        expect(name).toHaveFocus();
    });

    it("registers with the parsed payload", async () => {
        fb.registerWithEmail.mockResolvedValue({});
        renderApp();
        const { user, dialog } = await openDialog("Create account");
        await user.type(within(dialog).getByLabelText("Display name"), "  TanVuu Fan ");
        await user.type(within(dialog).getByLabelText("Email"), "tv@example.com");
        await user.type(within(dialog).getByLabelText("Password"), "justice2026");
        await user.type(within(dialog).getByLabelText("Confirm password"), "justice2026{Enter}");
        expect(fb.registerWithEmail).toHaveBeenCalledWith("TanVuu Fan", "tv@example.com", "justice2026");
    });

    it("announces Firebase failures through an alert without leaking the raw error", async () => {
        fb.signInWithEmail.mockRejectedValue(Object.assign(new Error("Firebase: Error (auth/invalid-credential)."), { code: "auth/invalid-credential" }));
        renderApp();
        const { user, dialog } = await openDialog("Sign in");
        await user.type(within(dialog).getByLabelText("Email"), "fan@example.com");
        await user.type(within(dialog).getByLabelText("Password"), "wrong-pass{Enter}");
        expect(await within(dialog).findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
        expect(dialog).not.toHaveTextContent("Firebase: Error");
        expect(dialog).toHaveAttribute("open");
    });

    it("switches mode without re-subscribing and clears stale errors", async () => {
        renderApp();
        const { user, dialog } = await openDialog("Sign in");
        await user.click(within(dialog).getByRole("button", { name: "Sign in" }));
        expect(within(dialog).getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
        await user.click(within(dialog).getByRole("button", { name: "Create an account" }));
        expect(dialog).toHaveAccessibleName("Create an account");
        expect(within(dialog).getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
        expect(fb.subscribeToAuth).toHaveBeenCalledTimes(1);
    });
});
