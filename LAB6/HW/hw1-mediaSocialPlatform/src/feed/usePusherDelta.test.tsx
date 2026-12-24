import { act, render } from "@testing-library/react";
import { StrictMode, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

const fake = vi.hoisted(() => {
    const clients: { handlers: Map<string, (p: unknown) => void>; channel: { bind: ReturnType<typeof vi.fn>; unbind_all: ReturnType<typeof vi.fn> }; unsubscribe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> }[] = [];
    return {
        clients,
        createPusherClient: vi.fn(() => {
            const handlers = new Map<string, (p: unknown) => void>();
            const channel = {
                bind: vi.fn((event: string, fn: (p: unknown) => void) => handlers.set(event, fn)),
                unbind_all: vi.fn(() => handlers.clear())
            };
            const client = { handlers, channel, subscribe: vi.fn(() => channel), unsubscribe: vi.fn(), disconnect: vi.fn() };
            clients.push(client);
            return client;
        })
    };
});

vi.mock("../lib/pusher", () => ({ createPusherClient: fake.createPusherClient }));

import { usePusherDelta } from "./usePusherDelta";
import type { Post } from "./types";

function Probe({ onDelta }: { onDelta: (p: Post) => void }) {
    usePusherDelta(onDelta);
    return null;
}

beforeEach(() => {
    fake.clients.length = 0;
    fake.createPusherClient.mockClear();
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

/** Renders and lets the deferred connect run. */
function mount(ui: ReactElement) {
    const result = render(ui);
    act(() => {
        vi.runOnlyPendingTimers();
    });
    return result;
}

describe("usePusherDelta", () => {
    it("subscribes to the feed channel and forwards validated posts", () => {
        const onDelta = vi.fn();
        mount(<Probe onDelta={onDelta} />);
        const client = fake.clients[0]!;
        expect(client.subscribe).toHaveBeenCalledWith("evidence-feed");
        const post = makePost();
        act(() => client.handlers.get("post-created")?.(post));
        expect(onDelta).toHaveBeenCalledWith(post);
    });

    it("drops malformed payloads (Rule 2: typeguard before render)", () => {
        const onDelta = vi.fn();
        mount(<Probe onDelta={onDelta} />);
        const emit = fake.clients[0]!.handlers.get("post-created")!;
        act(() => {
            emit(null);
            emit({ ...makePost(), _id: "not-an-id" });
            emit({ ...makePost(), sourceUrl: "javascript:alert(1)" });
            emit({ ...makePost(), mediaUrl: "https://evil.example/x.png" });
        });
        expect(onDelta).not.toHaveBeenCalled();
    });

    it("cleanup unbinds all, unsubscribes and disconnects", () => {
        const { unmount } = mount(<Probe onDelta={vi.fn()} />);
        const client = fake.clients[0]!;
        unmount();
        expect(client.channel.unbind_all).toHaveBeenCalledTimes(1);
        expect(client.unsubscribe).toHaveBeenCalledWith("evidence-feed");
        expect(client.disconnect).toHaveBeenCalledTimes(1);
    });

    it("StrictMode double-mount opens exactly one connection (none is opened then dropped)", () => {
        mount(
            <StrictMode>
                <Probe onDelta={vi.fn()} />
            </StrictMode>
        );
        expect(fake.clients).toHaveLength(1);
        expect(fake.clients[0]!.disconnect).not.toHaveBeenCalled();
    });

    it("an unmount before the deferred connect never creates a client", () => {
        const { unmount } = render(<Probe onDelta={vi.fn()} />);
        unmount();
        act(() => {
            vi.runOnlyPendingTimers();
        });
        expect(fake.createPusherClient).not.toHaveBeenCalled();
    });

    it("uses the latest callback without reconnecting", () => {
        const first = vi.fn();
        const second = vi.fn();
        const { rerender } = mount(<Probe onDelta={first} />);
        rerender(<Probe onDelta={second} />);
        act(() => fake.clients[0]!.handlers.get("post-created")?.(makePost()));
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
        expect(fake.createPusherClient).toHaveBeenCalledTimes(fake.clients.length);
        expect(fake.clients).toHaveLength(1);
    });
});
