import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { GIF_1PX, PNG_1PX, bearer, setup, uploadSigned } from "./helpers.js";

let ctx;
beforeAll(async () => {
    ctx = await setup();
});
afterAll(async () => {
    await ctx.teardown();
});
beforeEach(async () => {
    await Post.deleteMany({});
    ctx.events.length = 0;
    ctx.stub.resources.clear();
});

function sign(uid, body = { contentType: "image/png", size: PNG_1PX.length }) {
    return request(ctx.app).post("/api/v2/media/sign-cloudinary").set(bearer(uid)).send(body);
}

describe("signed direct upload: sign → FormData to Cloudinary → JSON post", () => {
    it("full flow stores the Cloudinary delivery URL", async () => {
        const signed = await sign("ana").expect(200);
        expect(signed.body).toMatchObject({ folder: "evidence-feed", ttl: 3600, overwrite: false });
        expect(signed.body.publicId).toMatch(/^ana\/[0-9a-f-]{36}$/);
        expect(signed.body.assetId).toBe(`evidence-feed/${signed.body.publicId}`);
        expect(signed.headers["cache-control"]).toBe("no-store");

        const uploaded = await uploadSigned(signed.body, PNG_1PX);
        expect(uploaded.status).toBe(200);

        const created = await request(ctx.app)
            .post("/api/v2/posts")
            .set(bearer("ana"))
            .send({ caption: "Replay frame", mediaPublicId: signed.body.assetId })
            .expect(201);
        expect(created.body.post.mediaUrl).toBe((await uploaded.json()).secure_url);
        expect(ctx.events.map((e) => e.event)).toEqual(["post-created"]);
    });

    it("rejects posting before the upload happened", async () => {
        const signed = await sign("ana").expect(200);
        const res = await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "c", mediaPublicId: signed.body.assetId }).expect(400);
        expect(res.body.details.mediaPublicId).toMatch(/Upload not found/);
    });

    it("rejects another user's public_id and arbitrary ids", async () => {
        const signed = await sign("ana").expect(200);
        await uploadSigned(signed.body, PNG_1PX);
        for (const mediaPublicId of [signed.body.assetId, signed.body.publicId, "evidence-feed/bob/../ana/x", "sample"]) {
            const res = await request(ctx.app).post("/api/v2/posts").set(bearer("bob")).send({ caption: "c", mediaPublicId }).expect(400);
            expect(res.body.details.mediaPublicId).toBe("Unknown upload");
        }
        expect(await Post.countDocuments()).toBe(0);
    });

    it("re-checks the stored resource: oversized or wrong-format assets are deleted and refused", async () => {
        const signed = await sign("ana").expect(200);
        // Simulate an asset that slipped past (e.g. an unsigned preset or a bigger plan limit).
        ctx.stub.resources.set(signed.body.assetId, {
            public_id: signed.body.assetId, format: "gif", bytes: GIF_1PX.length, version: 1,
            secure_url: `${ctx.media.deliveryPrefix}v1/${signed.body.assetId}.gif`, _body: GIF_1PX
        });
        const res = await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "c", mediaPublicId: signed.body.assetId }).expect(400);
        expect(res.body.details.mediaPublicId).toMatch(/JPEG, PNG or WebP image of 5 MB or less/);
        expect(ctx.stub.resources.has(signed.body.assetId)).toBe(false);

        const big = await sign("ana").expect(200);
        ctx.stub.resources.set(big.body.assetId, {
            public_id: big.body.assetId, format: "png", bytes: 5 * 1024 * 1024 + 1, version: 1,
            secure_url: `${ctx.media.deliveryPrefix}v1/${big.body.assetId}.png`, _body: PNG_1PX
        });
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "c", mediaPublicId: big.body.assetId }).expect(400);
    });

    it("text-only posts need no media round-trip; the API takes JSON only", async () => {
        const res = await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "Text only" }).expect(201);
        expect(res.body.post.mediaUrl).toBeNull();
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).attach("file", PNG_1PX, "a.png").field("caption", "c").expect(400);
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "x".repeat(20_000) }).expect(400);
    });
});

describe("GET /api/v2/posts", () => {
    it("returns newest first with a bounded limit", async () => {
        for (const caption of ["one", "two", "three"]) {
            await request(ctx.app).post("/api/v2/posts").set(bearer("a")).send({ caption }).expect(201);
        }
        const res = await request(ctx.app).get("/api/v2/posts?limit=2").expect(200);
        expect(res.body.posts.map((p) => p.caption)).toEqual(["three", "two"]);
        await request(ctx.app).get("/api/v2/posts?limit=500").expect(400);
    });
});

describe("Express 5 error handling", () => {
    it("forwards a rejected async handler to the JSON error handler", async () => {
        await mongoose.connection.db.collection("posts").insertOne({ authorUid: 1, caption: null, likedBy: "x", verifiedBy: [], createdAt: "bad", updatedAt: "bad" });
        const res = await request(ctx.app).get("/api/v2/posts").expect(500);
        expect(res.body).toEqual({ error: "Internal server error" });
    });

    it("unknown API routes are JSON 404s", async () => {
        await request(ctx.app).get("/api/posts").expect(404, { error: "Not found" });
    });
});
