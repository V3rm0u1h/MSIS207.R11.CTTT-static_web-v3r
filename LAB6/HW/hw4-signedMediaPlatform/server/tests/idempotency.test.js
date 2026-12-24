import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { bearer, setup } from "./helpers.js";

let ctx;
beforeAll(async () => {
    ctx = await setup();
    await Post.init(); // the unique (authorUid, clientId) index must exist before the race test
});
afterAll(async () => {
    await ctx.teardown();
});
beforeEach(async () => {
    await Post.deleteMany({});
    ctx.events.length = 0;
});

function create(uid, body) {
    return request(ctx.app).post("/api/v2/posts").set(bearer(uid)).send(body);
}

describe("optimistic submit idempotency (clientId)", () => {
    it("echoes clientId in the DTO so the client can replace its pending card", async () => {
        const clientId = randomUUID();
        const res = await create("ana", { caption: "Pending card", clientId }).expect(201);
        expect(res.body.post.clientId).toBe(clientId);
        expect(ctx.events[0].data.clientId).toBe(clientId);
    });

    it("a retried submit with the same clientId returns the original post (200), no duplicate, no second broadcast", async () => {
        const clientId = randomUUID();
        const first = await create("ana", { caption: "Once", clientId }).expect(201);
        const retry = await create("ana", { caption: "Once", clientId }).expect(200);
        expect(retry.body.post._id).toBe(first.body.post._id);
        expect(await Post.countDocuments()).toBe(1);
        expect(ctx.events).toHaveLength(1);
    });

    it("concurrent submits with the same clientId create exactly one post", async () => {
        const clientId = randomUUID();
        const results = await Promise.all(Array.from({ length: 5 }, () => create("ana", { caption: "Race", clientId })));
        expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
        expect(new Set(results.map((r) => r.body.post._id)).size).toBe(1);
        expect(await Post.countDocuments()).toBe(1);
    });

    it("the same clientId from another author is a different post", async () => {
        const clientId = randomUUID();
        await create("ana", { caption: "A", clientId }).expect(201);
        await create("bob", { caption: "B", clientId }).expect(201);
        expect(await Post.countDocuments()).toBe(2);
    });

    it("posts without clientId are unaffected, and a non-UUID clientId is a 400", async () => {
        await create("ana", { caption: "x" }).expect(201);
        await create("ana", { caption: "y" }).expect(201);
        const bad = await create("ana", { caption: "z", clientId: "1" }).expect(400);
        expect(bad.body.details.clientId).toBe("clientId must be a UUID");
        expect((await request(ctx.app).get("/api/v2/posts").expect(200)).body.posts.every((p) => p.clientId === null)).toBe(true);
    });
});
