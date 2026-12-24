import { describe, expect, it } from "vitest";
import { mergePosts } from "./postDelta";
import { makePost } from "../test/fixtures";

describe("mergePosts (delta-state sync)", () => {
    it("prepends a new post newest-first", () => {
        const old = makePost();
        const fresh = makePost();
        expect(mergePosts([old], [fresh]).map((p) => p._id)).toEqual([fresh._id, old._id]);
    });

    it("deduplicates by _id: the HTTP response and the Pusher echo yield one entry", () => {
        const post = makePost();
        const once = mergePosts([], [post]);
        const twice = mergePosts(once, [{ ...post }]);
        expect(twice).toHaveLength(1);
        expect(twice).toBe(once); // unchanged → same reference, no re-render
    });

    it("replaces an entry only with a strictly newer updatedAt", () => {
        const post = makePost();
        const newer = { ...post, likedBy: ["x"], updatedAt: new Date(Date.parse(post.updatedAt) + 1000).toISOString() };
        const merged = mergePosts([post], [newer]);
        expect(merged[0]?.likedBy).toEqual(["x"]);
        expect(mergePosts(merged, [post])).toBe(merged); // stale delta ignored
    });

    it("orders same-millisecond updates by rev", () => {
        const post = makePost();
        const r1 = { ...post, likedBy: ["a"], rev: 1 };
        const r2 = { ...post, likedBy: ["a", "b"], rev: 2 };
        expect(mergePosts(mergePosts([post], [r2]), [r1])[0]?.likedBy).toEqual(["a", "b"]);
    });

    it("keeps order stable when a delta arrives out of order or before the first page", () => {
        const [a, b, c] = [makePost(), makePost(), makePost()];
        const early = mergePosts([], [c!]);
        expect(mergePosts(early, [a!, b!, c!]).map((p) => p._id)).toEqual([c!._id, b!._id, a!._id]);
    });

    it("does not mutate its inputs", () => {
        const list = Object.freeze([makePost()]);
        expect(() => mergePosts(list, [makePost()])).not.toThrow();
        expect(list).toHaveLength(1);
    });
});
