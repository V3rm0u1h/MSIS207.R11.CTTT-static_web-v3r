import { useEffect, useRef } from "react";
import { createPusherClient } from "../lib/pusher";
import { parsePost, type Post } from "./types";

export const FEED_CHANNEL = "evidence-feed";
export const DELTA_EVENTS = ["post-created", "post-updated"] as const;

/**
 * Subscribes to the feed channel and hands each validated post delta to
 * `onDelta`. One connection per mount; the effect's cleanup unbinds every
 * handler, unsubscribes and disconnects (0.2 "Explicit Pusher cleanup"), so
 * StrictMode's mount/unmount/mount and route changes leave no live socket.
 * Malformed payloads are dropped, never rendered.
 */
export function usePusherDelta(onDelta: (post: Post) => void): void {
    const handlerRef = useRef(onDelta);
    useEffect(() => {
        handlerRef.current = onDelta;
    });

    useEffect(() => {
        let teardown: (() => void) | null = null;
        // Connect one macrotask later: StrictMode's mount→unmount→mount (and any
        // mount that is torn down immediately) then never opens a socket, so the
        // browser does not log "WebSocket is closed before the connection is
        // established".
        const timer = setTimeout(() => {
            const pusher = createPusherClient();
            if (!pusher) return;
            const channel = pusher.subscribe(FEED_CHANNEL);
            const handle = (payload: unknown) => {
                const post = parsePost(payload);
                if (post) handlerRef.current(post);
            };
            for (const event of DELTA_EVENTS) channel.bind(event, handle);
            teardown = () => {
                channel.unbind_all();
                pusher.unsubscribe(FEED_CHANNEL);
                pusher.disconnect();
            };
        }, 0);
        return () => {
            clearTimeout(timer);
            teardown?.();
        };
    }, []);
}
