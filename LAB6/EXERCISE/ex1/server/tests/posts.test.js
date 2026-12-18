import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { PNG_1PX, bearer, putSigned, setup } from "./helpers.js";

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
    ctx.store.objects.clear();
});

function sign(uid, body = { contentType: "image/png", size: PNG_1PX.length }) {
    return request(ctx.app).post("/api/v2/media/sign").set(bearer(uid)).send(body);
}

describe("presigned direct-upload flow (slide 1.1)", () => {
    it("sign → PUT bytes to storage → POST JSON metadata → post with CDN URL", async () => {
        const signed = await sign("ana").expect(201);
        expect(signed.body).toMatchObject({ method: "PUT", headers: { "Content-Type": "image/png" }, expiresIn: 300 });
        expect(signed.body.key).toMatch(/^uploads\/ana\/[0-9a-f-]{36}\.png$/);
        expect(signed.headers["cache-control"]).toBe("no-store");

        const put = await putSigned(signed.body, PNG_1PX);
        expect(put.status).toBe(200);
        expect(ctx.store.objects.get(signed.body.key)?.body.equals(PNG_1PX)).toBe(true);

        const created = await request(ctx.app)
            .post("/api/v2/posts")
            .set(bearer("ana"))
            .send({ caption: "Replay frame", mediaKey: signed.body.key })
            .expect(201);
        expect(created.body.post.mediaUrl).toBe(signed.body.publicUrl);
        expect(ctx.events.map((e) => e.event)).toEqual(["post-created"]);

        const cdn = await fetch(created.body.post.mediaUrl);
        expect(cdn.headers.get("content-type")).toBe("image/png");
        expect(Buffer.from(await cdn.arrayBuffer()).equals(PNG_1PX)).toBe(true);
    });

    it("text-only posts need no storage round-trip", async () => {
        const res = await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "Text only" }).expect(201);
        expect(res.body.post.mediaUrl).toBeNull();
    });

    it("rejects posting a key before its bytes were uploaded", async () => {
        const signed = await sign("ana").expect(201);
        const res = await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "c", mediaKey: signed.body.key }).expect(400);
        expect(res.body.details.mediaKey).toMatch(/Upload not found/);
    });

    it("rejects another user's key and arbitrary keys (no hotlinking others' uploads)", async () => {
        const signed = await sign("ana").expect(201);
        await putSigned(signed.body, PNG_1PX);
        for (const mediaKey of [signed.body.key, "uploads/bob/../ana/x.png", "../../etc/passwd"]) {
            const res = await request(ctx.app).post("/api/v2/posts").set(bearer("bob")).send({ caption: "c", mediaKey }).expect(400);
            expect(res.body.details.mediaKey).toBe("Unknown upload");
        }
        expect(await Post.countDocuments()).toBe(0);
    });

    it("the API never receives file bytes: JSON only, 16 kB body cap", async () => {
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).attach("media", PNG_1PX, "a.png").field("caption", "c").expect(400);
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
