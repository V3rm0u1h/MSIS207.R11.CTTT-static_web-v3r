import { describe, expect, it } from "vitest";
import { makePost } from "../test/fixtures";
import { feedReducer, type FeedState } from "./useEvidenceFeed";
import type { PendingPost } from "./types";

const CID = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
const pending: PendingPost = { clientId: CID, authorName: "Ana", caption: "Optimistic", sourceUrl: null, mediaUrl: null };
const ready = (over: Partial<FeedState> = {}): FeedState => ({ status: "ready", posts: [], pending: [], ...over });

describe("feedReducer optimistic posts", () => {
    it("adds a pending card at the top, once per clientId", () => {
        const one = feedReducer(ready(), { type: "optimistic", post: pending });
        expect(one.pending).toEqual([pending]);
        expect(feedReducer(one, { type: "optimistic", post: pending })).toBe(one);
    });

    it("the HTTP response replaces the pending card with the server post", () => {
        const s = feedReducer(ready({ pending: [pending] }), { type: "delta", posts: [makePost({ clientId: CID })] });
        expect(s.pending).toEqual([]);
        expect(s.posts).toHaveLength(1);
    });

    it("a Pusher echo arriving before the HTTP response also settles it, and the late response adds no duplicate", () => {
        const server = makePost({ clientId: CID });
        const echoed = feedReducer(ready({ pending: [pending] }), { type: "delta", posts: [server] });
        expect(echoed.pending).toEqual([]);
        const responded = feedReducer(echoed, { type: "delta", posts: [server] });
        expect(responded).toBe(echoed);
        expect(responded.posts).toHaveLength(1);
    });

    it("a confirmed post blocks a stale optimistic re-add (retry after success)", () => {
        const s = ready({ posts: [makePost({ clientId: CID })] });
        expect(feedReducer(s, { type: "optimistic", post: pending })).toBe(s);
    });

    it("rollback removes only that pending card", () => {
        const other = { ...pending, clientId: "5b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d" };
        const s = feedReducer(ready({ pending: [pending, other] }), { type: "rollback", clientId: CID });
        expect(s.pending).toEqual([other]);
        expect(feedReducer(s, { type: "rollback", clientId: CID })).toBe(s);
    });

    it("other users' posts (clientId null or different) leave pending cards alone", () => {
        const s = ready({ pending: [pending] });
        const next = feedReducer(s, { type: "delta", posts: [makePost(), makePost({ clientId: "6b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d" })] });
        expect(next.pending).toBe(s.pending);
    });
});
