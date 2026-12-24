import { useCallback, useEffect, useReducer } from "react";
import { fetchPosts } from "../lib/api";
import { mergePosts } from "./postDelta";
import { usePusherDelta } from "./usePusherDelta";
import type { PendingPost, Post } from "./types";

export type FeedStatus = "loading" | "ready" | "error";

export interface FeedState {
    status: FeedStatus;
    posts: Post[];
    /** Optimistic posts awaiting the server, newest first. */
    pending: PendingPost[];
}

export type FeedAction =
    | { type: "loaded"; posts: Post[] }
    | { type: "failed" }
    | { type: "delta"; posts: Post[] }
    | { type: "optimistic"; post: PendingPost }
    | { type: "rollback"; clientId: string };

/** Drops pending cards that a confirmed server post (same clientId) now stands for. */
function settle(pending: PendingPost[], confirmed: readonly Post[]): PendingPost[] {
    const ids = new Set(confirmed.map((p) => p.clientId).filter((id): id is string => id !== null));
    if (ids.size === 0) return pending;
    const left = pending.filter((p) => !ids.has(p.clientId));
    return left.length === pending.length ? pending : left;
}

export function feedReducer(state: FeedState, action: FeedAction): FeedState {
    switch (action.type) {
        case "loaded":
            // Deltas may have arrived while the first page was in flight: merge, don't overwrite.
            return { ...state, status: "ready", posts: mergePosts(state.posts, action.posts), pending: settle(state.pending, action.posts) };
        case "failed":
            return { ...state, status: "error" };
        case "delta": {
            const posts = mergePosts(state.posts, action.posts);
            const pending = settle(state.pending, action.posts);
            return posts === state.posts && pending === state.pending ? state : { ...state, posts, pending };
        }
        case "optimistic":
            // A retry reuses its clientId: never show the same pending card twice,
            // and never show one the server already confirmed.
            if (state.pending.some((p) => p.clientId === action.post.clientId)) return state;
            if (state.posts.some((p) => p.clientId === action.post.clientId)) return state;
            return { ...state, pending: [action.post, ...state.pending] };
        case "rollback": {
            const pending = state.pending.filter((p) => p.clientId !== action.clientId);
            return pending.length === state.pending.length ? state : { ...state, pending };
        }
    }
}

/** Loads the feed once, then stays current from Pusher deltas (no refetch). */
export function useEvidenceFeed() {
    const [state, dispatch] = useReducer(feedReducer, { status: "loading", posts: [], pending: [] });

    useEffect(() => {
        const controller = new AbortController();
        fetchPosts(controller.signal).then(
            (posts) => dispatch({ type: "loaded", posts }),
            (err: unknown) => {
                if (!controller.signal.aborted) dispatch({ type: "failed" });
                void err;
            }
        );
        return () => controller.abort();
    }, []);

    const applyDelta = useCallback((post: Post) => dispatch({ type: "delta", posts: [post] }), []);
    const addPending = useCallback((post: PendingPost) => dispatch({ type: "optimistic", post }), []);
    const rollbackPending = useCallback((clientId: string) => dispatch({ type: "rollback", clientId }), []);
    usePusherDelta(applyDelta);

    return { ...state, applyDelta, addPending, rollbackPending };
}
