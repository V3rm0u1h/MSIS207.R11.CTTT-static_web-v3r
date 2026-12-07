import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

// Records every Pusher client the hook creates.
const pusher = vi.hoisted(() => ({ instances: [] }));
vi.mock("pusher-js", () => {
    class MockPusher {
        constructor(key, options) {
            this.key = key;
            this.options = options;
            this.connected = true;
            this.subscribed = [];
            this.unsubscribed = [];
            this.channels = {};
            pusher.instances.push(this);
        }
        subscribe(name) {
            this.subscribed.push(name);
            const handlers = {};
            const channel = {
                handlers,
                bind: vi.fn((event, fn) => { (handlers[event] ||= []).push(fn); }),
                unbind_all: vi.fn(() => { for (const k of Object.keys(handlers)) delete handlers[k]; }),
                emit: (event, data) => (handlers[event] || []).forEach((fn) => fn(data))
            };
            this.channels[name] = channel;
            return channel;
        }
        unsubscribe(name) { this.unsubscribed.push(name); }
        disconnect() { this.connected = false; }
    }
    return { default: MockPusher };
});

import { useRealtimeRoom } from "./useRealtimeRoom";

const live = () => pusher.instances.filter((c) => c.connected);

beforeEach(() => {
    pusher.instances.length = 0;
    vi.stubEnv("VITE_PUSHER_KEY", "test-key");
    vi.stubEnv("VITE_PUSHER_CLUSTER", "ap1");
});
afterEach(() => vi.unstubAllEnvs());

describe("useRealtimeRoom", () => {
    test("reads key and cluster from import.meta.env and subscribes to room-<id>", () => {
        renderHook(() => useRealtimeRoom("general", () => {}));
        expect(pusher.instances).toHaveLength(1);
        const [client] = pusher.instances;
        expect(client.key).toBe("test-key");
        expect(client.options).toEqual({ cluster: "ap1" });
        expect(client.subscribed).toEqual(["room-general"]);
        expect(client.channels["room-general"].bind).toHaveBeenCalledWith("chat-message", expect.any(Function));
    });

    test("re-renders (new callbacks, new messages) never reconnect", () => {
        const { rerender } = renderHook(({ room, cb }) => useRealtimeRoom(room, cb), {
            initialProps: { room: "general", cb: () => {} }
        });
        for (let i = 0; i < 10; i++) rerender({ room: "general", cb: () => i });
        expect(pusher.instances).toHaveLength(1);
        expect(live()).toHaveLength(1);
    });

    test("switching rooms fully cleans up the old room before subscribing", () => {
        const { rerender } = renderHook(({ room }) => useRealtimeRoom(room, () => {}), {
            initialProps: { room: "general" }
        });
        const first = pusher.instances[0];
        const firstChannel = first.channels["room-general"];
        rerender({ room: "petition" });

        expect(firstChannel.unbind_all).toHaveBeenCalledTimes(1);
        expect(first.unsubscribed).toEqual(["room-general"]);
        expect(first.connected).toBe(false);
        expect(pusher.instances).toHaveLength(2);
        expect(pusher.instances[1].subscribed).toEqual(["room-petition"]);
        expect(live()).toHaveLength(1);
    });

    test("unmount disconnects every client (no leaked sockets)", () => {
        const { rerender, unmount } = renderHook(({ room }) => useRealtimeRoom(room, () => {}), {
            initialProps: { room: "general" }
        });
        rerender({ room: "handcam" });
        rerender({ room: "petition" });
        unmount();
        expect(pusher.instances).toHaveLength(3);
        expect(live()).toHaveLength(0);
    });

    test("delivers chat-message events to the callback", () => {
        const onMessage = vi.fn();
        renderHook(() => useRealtimeRoom("general", onMessage));
        const payload = { _id: "m1", text: "hi" };
        pusher.instances[0].channels["room-general"].emit("chat-message", payload);
        expect(onMessage).toHaveBeenCalledWith(payload);
    });
});
