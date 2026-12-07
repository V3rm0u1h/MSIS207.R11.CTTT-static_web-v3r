import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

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

import ChatRoomBase, { mergeMessages, toMessage } from "./ChatRoom";
import { AuthProvider } from "../context/AuthProvider";

const ChatRoom = () => <AuthProvider><ChatRoomBase /></AuthProvider>;

const emit = (room, data) => act(() => pusher.instances.at(-1).channels[`room-${room}`].emit(data));

beforeEach(() => { pusher.instances.length = 0; });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("ChatRoom", () => {
    test("without env keys: shows a notice and never constructs Pusher", () => {
        vi.stubEnv("VITE_PUSHER_KEY", "");
        vi.stubEnv("VITE_PUSHER_CLUSTER", "");
        render(<ChatRoom />);
        expect(screen.getByRole("status").textContent).toMatch(/Realtime not configured/);
        expect(screen.getByText(/Sign-in is not configured/)).toBeTruthy();
        expect(screen.getByRole("textbox", { name: "Message" }).disabled).toBe(true);
        expect(pusher.instances).toHaveLength(0);
    });

    test("renders live messages once per _id, as text, and resets per room", () => {
        vi.stubEnv("VITE_PUSHER_KEY", "k");
        vi.stubEnv("VITE_PUSHER_CLUSTER", "ap1");
        render(<ChatRoom />);
        const msg = { _id: "a1", text: "<img src=x onerror=alert(1)>", senderName: "Lan", createdAt: "2026-12-07T10:00:00.000Z" };
        emit("general", msg);
        emit("general", msg); // duplicate delivery
        emit("general", { _id: "a2", text: "second", senderName: "Minh", createdAt: "2026-12-07T10:01:00.000Z" });
        emit("general", { text: "no id" }); // malformed, dropped

        const items = screen.getAllByRole("listitem").filter((li) => li.className === "chat-message");
        expect(items).toHaveLength(2);
        expect(items[0].textContent).toContain("<img src=x onerror=alert(1)>");
        expect(document.querySelector(".chat-message img")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Petition" }));
        expect(pusher.instances).toHaveLength(2);
        expect(pusher.instances[0].connected).toBe(false);
        expect(screen.getByText("No messages in this room yet.")).toBeTruthy();
    });

    test("helpers: toMessage validates, mergeMessages dedupes and orders", () => {
        expect(toMessage(null)).toBeNull();
        expect(toMessage({ _id: 1, text: "x" })).toBeNull();
        const a = { _id: "a", text: "1", senderName: "x", createdAt: "2026-01-01T00:00:02Z" };
        const b = { _id: "b", text: "2", senderName: "y", createdAt: "2026-01-01T00:00:01Z" };
        expect(mergeMessages([a], [b, a]).map((m) => m._id)).toEqual(["b", "a"]);
    });
});
