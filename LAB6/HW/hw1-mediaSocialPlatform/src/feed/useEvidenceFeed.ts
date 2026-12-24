import { useCallback, useEffect, useReducer } from "react";
import { fetchPosts } from "../lib/api";
import { mergePosts } from "./postDelta";
import { usePusherDelta } from "./usePusherDelta";
import type { Post } from "./types";

export type FeedStatus = "loading" | "ready" | "error";

interface FeedState {
    status: FeedStatus;
    posts: Post[];
}

type FeedAction = { type: "loaded"; posts: Post[] } | { type: "failed" } | { type: "delta"; posts: Post[] };

function reducer(state: FeedState, action: FeedAction): FeedState {
    switch (action.type) {
        case "loaded":
            // Deltas may have arrived while the first page was in flight: merge, don't overwrite.
            return { status: "ready", posts: mergePosts(state.posts, action.posts) };
        case "failed":
            return { ...state, status: "error" };
        case "delta": {
            const posts = mergePosts(state.posts, action.posts);
            return posts === state.posts ? state : { ...state, posts };
        }
    }
}

/** Loads the feed once, then stays current from Pusher deltas (no refetch). */
export function useEvidenceFeed() {
    const [state, dispatch] = useReducer(reducer, { status: "loading", posts: [] });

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
    usePusherDelta(applyDelta);

    return { ...state, applyDelta };
}
