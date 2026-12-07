import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor } from "@testing-library/react";

const pusher = vi.hoisted(() => ({ instances: [] }));
vi.mock("pusher-js", () => {
    class MockPusher {
        constructor() { this.connected = true; this.channels = {}; pusher.instances.push(this); }
        subscribe(name) {
            const handlers = [];
            const channel = { bind: (_e, fn) => handlers.push(fn), unbind_all: () => (handlers.length = 0), emit: (d) => handlers.forEach((fn) => fn(d)) };
            this.channels[name] = channel;
            return channel;
        }
        unsubscribe() {}
        disconnect() { this.connected = false; }
    }
    return { default: MockPusher };
});

// Signed-in user; getIdToken returns a fresh token per call. The context value
// is stable across renders, exactly like the memoised AuthProvider.
const auth = vi.hoisted(() => {
    const state = { tokens: 0 };
    state.value = {
        status: "signed-in",
        user: { uid: "uid-lan", name: "Lan" },
        signIn: () => {},
        getIdToken: async () => `id-token-${++state.tokens}`
    };
    return state;
});
vi.mock("../context/AuthProvider", () => ({ useAuth: () => auth.value }));

import ChatRoom from "./ChatRoom";

const HISTORY = [
    { _id: "h1", roomId: "general", text: "earlier", senderName: "Minh", createdAt: "2026-12-07T09:00:00.000Z" }
];
const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
let fetchMock;
const broadcast = (data) => act(() => pusher.instances.at(-1).channels["room-general"].emit(data));
const texts = () => [...document.querySelectorAll(".chat-message__text")].map((p) => p.textContent);

beforeEach(() => {
    pusher.instances.length = 0;
    auth.tokens = 0;
    fetchMock = vi.fn((url, opts = {}) => {
        if (!opts.method) return json(200, HISTORY);
        return json(201, { _id: "new1", roomId: "general", text: JSON.parse(opts.body).text, senderName: "Lan", createdAt: "2026-12-07T10:00:00.000Z" });
    });
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("ChatRoom end-to-end wiring", () => {
    test("loads history with a Bearer token, sends via POST, shows the broadcast once", async () => {
        vi.stubEnv("VITE_PUSHER_KEY", "k");
        vi.stubEnv("VITE_PUSHER_CLUSTER", "ap1");
        render(<ChatRoom />);

        await waitFor(() => expect(texts()).toEqual(["earlier"]));
        const [historyUrl, historyOpts] = fetchMock.mock.calls[0];
        expect(historyUrl).toBe("/api/v2/rooms/general/messages?limit=50");
        expect(historyOpts.headers.Authorization).toBe("Bearer id-token-1");

        const input = screen.getByRole("textbox", { name: "Message" });
        fireEvent.change(input, { target: { value: "  Release the handcam  " } });
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));

        const [postUrl, postOpts] = fetchMock.mock.calls[1];
        expect(postUrl).toBe("/api/v2/rooms/general/messages");
        expect(postOpts.method).toBe("POST");
        expect(postOpts.headers.Authorization).toBe("Bearer id-token-2");
        expect(JSON.parse(postOpts.body)).toEqual({ text: "Release the handcam" });
        expect(input.value).toBe("");
        // Not shown until the change-stream broadcast arrives
        expect(texts()).toEqual(["earlier"]);

        const payload = { _id: "new1", text: "Release the handcam", senderName: "Lan", createdAt: "2026-12-07T10:00:00.000Z" };
        broadcast(payload);
        broadcast(payload); // duplicate delivery
        expect(texts()).toEqual(["earlier", "Release the handcam"]);
        expect(pusher.instances).toHaveLength(1);
    });

    test("realtime off: the server-confirmed document is shown after POST", async () => {
        vi.stubEnv("VITE_PUSHER_KEY", "");
        vi.stubEnv("VITE_PUSHER_CLUSTER", "");
        render(<ChatRoom />);
        await waitFor(() => expect(texts()).toEqual(["earlier"]));
        fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "hello" } });
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
        expect(texts()).toEqual(["earlier", "hello"]);
        expect(pusher.instances).toHaveLength(0);
    });

    test("401 on send: accessible error, draft kept, nothing shown", async () => {
        vi.stubEnv("VITE_PUSHER_KEY", "k");
        vi.stubEnv("VITE_PUSHER_CLUSTER", "ap1");
        fetchMock.mockImplementation((url, opts = {}) =>
            opts.method ? json(401, { error: "Invalid or expired token" }) : json(200, HISTORY));
        render(<ChatRoom />);
        await waitFor(() => expect(texts()).toEqual(["earlier"]));
        const input = screen.getByRole("textbox", { name: "Message" });
        fireEvent.change(input, { target: { value: "keep me" } });
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
        expect(screen.getByRole("alert").textContent).toMatch(/session has expired/);
        expect(input.value).toBe("keep me");
        expect(texts()).toEqual(["earlier"]);
    });

    test("history failure is reported without breaking live messages", async () => {
        vi.stubEnv("VITE_PUSHER_KEY", "k");
        vi.stubEnv("VITE_PUSHER_CLUSTER", "ap1");
        fetchMock.mockImplementation(() => Promise.reject(new TypeError("Failed to fetch")));
        render(<ChatRoom />);
        await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Couldn’t load history/));
        broadcast({ _id: "live1", text: "still live", senderName: "Minh", createdAt: "2026-12-07T11:00:00.000Z" });
        expect(texts()).toEqual(["still live"]);
    });
});
