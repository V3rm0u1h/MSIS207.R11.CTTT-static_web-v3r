import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { bearer, setup } from "./helpers.js";

let ctx;
let postId;
beforeAll(async () => {
    ctx = await setup();
});
afterAll(async () => {
    await ctx.teardown();
});
beforeEach(async () => {
    await Post.deleteMany({});
    const res = await request(ctx.app).post("/api/v2/posts").set(bearer("author")).send({ caption: "Ruling: permanent ban" }).expect(201);
    postId = res.body.post._id;
    ctx.events.length = 0;
});

describe("PUT/DELETE /api/v2/posts/:id/likes", () => {
    it("401 without a token", async () => {
        await request(ctx.app).put(`/api/v2/posts/${postId}/likes`).expect(401);
    });

    it("adds and removes the caller, bumping rev and broadcasting post-updated", async () => {
        const liked = await request(ctx.app).put(`/api/v2/posts/${postId}/likes`).set(bearer("ana")).expect(200);
        expect(liked.body.post).toMatchObject({ likedBy: ["ana"], rev: 1 });
        expect(ctx.events).toEqual([{ channel: "evidence-feed", event: "post-updated", data: liked.body.post }]);

        const unliked = await request(ctx.app).delete(`/api/v2/posts/${postId}/likes`).set(bearer("ana")).expect(200);
        expect(unliked.body.post).toMatchObject({ likedBy: [], rev: 2 });
    });

    it("is idempotent: repeating PUT neither duplicates nor broadcasts", async () => {
        await request(ctx.app).put(`/api/v2/posts/${postId}/likes`).set(bearer("ana")).expect(200);
        const again = await request(ctx.app).put(`/api/v2/posts/${postId}/likes`).set(bearer("ana")).expect(200);
        expect(again.body.post).toMatchObject({ likedBy: ["ana"], rev: 1 });
        expect(ctx.events).toHaveLength(1);
    });

    it("concurrent likes from different users are all kept", async () => {
        const users = ["a1", "b2", "c3", "d4", "e5"];
        await Promise.all(users.map((u) => request(ctx.app).put(`/api/v2/posts/${postId}/likes`).set(bearer(u)).expect(200)));
        const doc = await Post.findById(postId).lean();
        expect([...doc.likedBy].sort()).toEqual(users);
        expect(doc.rev).toBe(5);
    });

    it("concurrent duplicate PUTs by one user change it once and broadcast once", async () => {
        await Promise.all(Array.from({ length: 6 }, () => request(ctx.app).put(`/api/v2/posts/${postId}/likes`).set(bearer("ana")).expect(200)));
        const doc = await Post.findById(postId).lean();
        expect(doc).toMatchObject({ likedBy: ["ana"], rev: 1 });
        expect(ctx.events).toHaveLength(1);
    });

    it("404 for unknown or malformed ids", async () => {
        await request(ctx.app).put("/api/v2/posts/0123456789abcdef01234567/likes").set(bearer("ana")).expect(404);
        await request(ctx.app).put("/api/v2/posts/not-an-id/likes").set(bearer("ana")).expect(404);
    });
});

describe("PUT/DELETE /api/v2/posts/:id/verifications", () => {
    it("lets another user verify and un-verify", async () => {
        const res = await request(ctx.app).put(`/api/v2/posts/${postId}/verifications`).set(bearer("ana")).expect(200);
        expect(res.body.post.verifiedBy).toEqual(["ana"]);
        await request(ctx.app).delete(`/api/v2/posts/${postId}/verifications`).set(bearer("ana")).expect(200);
    });

    it("403 when the author tries to verify their own evidence", async () => {
        await request(ctx.app).put(`/api/v2/posts/${postId}/verifications`).set(bearer("author")).expect(403);
        expect(ctx.events).toEqual([]);
    });
});
