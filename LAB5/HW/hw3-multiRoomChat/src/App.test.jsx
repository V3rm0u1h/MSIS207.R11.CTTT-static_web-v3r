import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({
    listener: null, unsubscribe: null, auth: { currentUser: null }, pushers: [], popup: null
}));
vi.mock("firebase/app", () => ({ getApps: () => [], getApp: () => ({}), initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
    getAuth: () => m.auth,
    connectAuthEmulator: () => {},
    GoogleAuthProvider: class { providerId = "google.com"; },
    signInWithPopup: (...a) => m.popup(...a),
    signOut: () => Promise.resolve(),
    onAuthStateChanged: (_a, cb) => { m.listener = cb; return m.unsubscribe; }
}));
vi.mock("pusher-js", async () => {
    const { MockPusherFactory } = await import("./test/mocks");
    return { default: MockPusherFactory.create(m) };
});

const ENV = {
    VITE_FIREBASE_API_KEY: "k", VITE_FIREBASE_AUTH_DOMAIN: "d.example", VITE_FIREBASE_PROJECT_ID: "demo-hw3",
    VITE_PUSHER_KEY: "pk", VITE_PUSHER_CLUSTER: "ap1"
};

const doc = (over = {}) => ({
    _id: "m1", roomId: "appeal-hub", text: "hello", senderName: "Mod", role: "moderator",
    createdAt: "2026-12-01T10:00:00.000Z", ...over
});

let fetchMock;
async function renderApp({ signedIn = true, env = ENV } = {}) {
    vi.resetModules();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const { default: App } = await import("./App");
    const view = render(<App />);
    if (signedIn) {
        m.auth.currentUser = { uid: "u1", displayName: "Huong Giang", getIdToken: () => Promise.resolve("tok-1") };
        await act(async () => m.listener?.(m.auth.currentUser));
    } else {
        await act(async () => m.listener?.(null));
    }
    return view;
}

beforeEach(() => {
    m.listener = null;
    m.unsubscribe = vi.fn();
    m.auth = { currentUser: null };
    m.pushers.length = 0;
    m.popup = vi.fn(() => Promise.resolve());
    fetchMock = vi.fn(async (url, init = {}) => {
        if (init.method === "POST") {
            const { text } = JSON.parse(init.body);
            return new Response(JSON.stringify(doc({ _id: "new", text, senderName: "Huong Giang", role: "member" })), { status: 201 });
        }
        const room = url.includes("hen-ho") ? "hen-ho" : "appeal-hub";
        return new Response(JSON.stringify([doc({ roomId: room, _id: `${room}-1`, text: `history ${room}` })]), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

const live = () => m.pushers.filter((p) => p.connected);

describe("multi-room chat", () => {
    test("signed in: loads history with a Bearer token and subscribes to exactly one room channel", async () => {
        await renderApp();
        expect(await screen.findByText("history appeal-hub")).toBeInTheDocument();
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("/api/v2/rooms/appeal-hub/messages?limit=50");
        expect(init.headers.Authorization).toBe("Bearer tok-1");
        expect(live()).toHaveLength(1);
        expect(live()[0].subscribed).toEqual(["room-appeal-hub"]);
    });

    test("20+ broadcasts never open a second socket and render in order", async () => {
        await renderApp();
        await screen.findByText("history appeal-hub");
        const channel = live()[0].channels["room-appeal-hub"];
        await act(async () => {
            for (let i = 0; i < 25; i++) {
                channel.emit("new-message", doc({ _id: `b${i}`, text: `burst ${i}`, createdAt: `2026-12-01T11:00:${String(i).padStart(2, "0")}.000Z` }));
            }
        });
        expect(m.pushers).toHaveLength(1);
        const items = within(screen.getByRole("list", { name: /Messages in Community Appeal Hub/ })).getAllByRole("listitem");
        expect(items).toHaveLength(26);
        expect(items[1]).toHaveTextContent("burst 0");
        expect(items[25]).toHaveTextContent("burst 24");
    });

    test("duplicate and malformed broadcasts are ignored (merge by _id, typeguard)", async () => {
        await renderApp();
        await screen.findByText("history appeal-hub");
        const channel = live()[0].channels["room-appeal-hub"];
        await act(async () => {
            channel.emit("new-message", doc({ _id: "x", text: "once" }));
            channel.emit("new-message", doc({ _id: "x", text: "once" }));
            channel.emit("new-message", { _id: 5, text: "bad" });
            channel.emit("new-message", doc({ _id: "y", roomId: "not-a-room" }));
        });
        expect(screen.getAllByText("once")).toHaveLength(1);
        expect(screen.queryByText("bad")).not.toBeInTheDocument();
    });

    test("switching rooms tears down the old socket before the new one is live", async () => {
        const user = userEvent.setup();
        await renderApp();
        await screen.findByText("history appeal-hub");
        await user.click(screen.getByRole("button", { name: /Rooms/ }));
        await user.click(screen.getByRole("button", { name: /Hẹn Hò Nhưng Không Yêu/ }));
        expect(await screen.findByText("history hen-ho")).toBeInTheDocument();
        expect(m.pushers).toHaveLength(2);
        expect(m.pushers[0].connected).toBe(false);
        expect(m.pushers[0].unsubscribed).toEqual(["room-appeal-hub"]);
        expect(live()).toHaveLength(1);
        expect(live()[0].subscribed).toEqual(["room-hen-ho"]);
        expect(screen.getByRole("heading", { level: 2, name: "Hẹn Hò Nhưng Không Yêu" })).toHaveAttribute("lang", "vi");
    });

    test("drawer toggle reflects state in aria-expanded and closes after choosing a room", async () => {
        const user = userEvent.setup();
        await renderApp();
        const toggle = screen.getByRole("button", { name: /Rooms/ });
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(toggle).toHaveAttribute("aria-controls", "room-drawer");
        await user.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        expect(document.getElementById("room-drawer")).toHaveAttribute("data-open", "true");
        await user.keyboard("{Escape}");
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(toggle).toHaveFocus();
        await user.click(toggle);
        await user.click(screen.getByRole("button", { name: /Community Appeal Hub/ }));
        expect(toggle).toHaveAttribute("aria-expanded", "false");
    });

    test("send posts once with the token; the message arrives via the broadcast", async () => {
        const user = userEvent.setup();
        await renderApp();
        await screen.findByText("history appeal-hub");
        await user.type(screen.getByLabelText("Message Community Appeal Hub"), "Reel tanvuu-d2-a needs a source");
        await user.click(screen.getByRole("button", { name: "Send" }));
        const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
        expect(posts).toHaveLength(1);
        expect(posts[0][1].headers.Authorization).toBe("Bearer tok-1");
        expect(screen.getByLabelText("Message Community Appeal Hub")).toHaveValue("");
        await act(async () => live()[0].channels["room-appeal-hub"].emit("new-message",
            doc({ _id: "new", text: "Reel tanvuu-d2-a needs a source", senderName: "Huong Giang", role: "member", createdAt: "2026-12-01T12:00:00.000Z" })));
        const mine = screen.getByText("Reel tanvuu-d2-a needs a source").closest("li");
        expect(mine).toHaveClass("bubble--mine");
        expect(mine).toHaveTextContent("You");
    });

    test("a 401 keeps the draft and announces the error", async () => {
        const user = userEvent.setup();
        await renderApp();
        await screen.findByText("history appeal-hub");
        fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ error: "Invalid token" }), { status: 401 }));
        await user.type(screen.getByLabelText("Message Community Appeal Hub"), "keep me");
        await user.click(screen.getByRole("button", { name: "Send" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Your session has expired");
        expect(screen.getByLabelText("Message Community Appeal Hub")).toHaveValue("keep me");
    });

    test("signed out: no token request, composer disabled, sign-in button calls the popup", async () => {
        const user = userEvent.setup();
        await renderApp({ signedIn: false });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(screen.getByLabelText("Message Community Appeal Hub")).toBeDisabled();
        await user.click(screen.getByRole("button", { name: "Sign in with Google" }));
        expect(m.popup).toHaveBeenCalledTimes(1);
        expect(m.popup.mock.calls[0][1].providerId).toBe("google.com");
    });

    test("without Pusher env no socket is created and sent messages still appear", async () => {
        const user = userEvent.setup();
        const { VITE_PUSHER_KEY, VITE_PUSHER_CLUSTER, ...rest } = ENV;
        await renderApp({ env: { ...rest, VITE_PUSHER_KEY: "", VITE_PUSHER_CLUSTER: "" } });
        await screen.findByText("history appeal-hub");
        expect(m.pushers).toHaveLength(0);
        await user.type(screen.getByLabelText("Message Community Appeal Hub"), "offline mode");
        await user.click(screen.getByRole("button", { name: "Send" }));
        expect(await screen.findByText("offline mode")).toBeInTheDocument();
    });

    test("untrusted message text renders as text, never as markup (rule 3)", async () => {
        await renderApp();
        await screen.findByText("history appeal-hub");
        const payload = '<img src=x onerror="window.__pwned=1">';
        await act(async () => live()[0].channels["room-appeal-hub"].emit("new-message", doc({ _id: "xss", text: payload })));
        expect(screen.getByText(payload)).toBeInTheDocument();
        expect(document.querySelector("img")).toBeNull();
        expect(window.__pwned).toBeUndefined();
    });

    test("tactical room embeds the HenHo analyzer; appeal hub embeds the sourced brief", async () => {
        const user = userEvent.setup();
        await renderApp();
        expect(screen.getByRole("heading", { name: "Case brief" })).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: /Rooms/ }));
        await user.click(screen.getByRole("button", { name: /Hẹn Hò Nhưng Không Yêu/ }));
        expect(screen.getByRole("article", { name: "Hen Ho Khong Yeu Analyzer" })).toBeInTheDocument();
    });

    test("unmount disconnects every socket and the auth listener", async () => {
        const view = await renderApp();
        await screen.findByText("history appeal-hub");
        view.unmount();
        expect(live()).toHaveLength(0);
        expect(m.unsubscribe).toHaveBeenCalledTimes(1);
    });
});
