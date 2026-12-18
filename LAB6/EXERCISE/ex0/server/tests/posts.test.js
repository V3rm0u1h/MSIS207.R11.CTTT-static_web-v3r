import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { PNG_1PX, bearer, setup } from "./helpers.js";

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
    for (const name of await readdir(ctx.mediaDir)) await rm(join(ctx.mediaDir, name));
});

describe("POST /api/posts (multipart from native FormData)", () => {
    it("401 without a bearer token, 401 with a bad one", async () => {
        await request(ctx.app).post("/api/posts").field("caption", "x").expect(401);
        await request(ctx.app).post("/api/posts").set("Authorization", "Bearer forged").field("caption", "x").expect(401);
        expect(await Post.countDocuments()).toBe(0);
    });

    it("creates a text post, stamps the verified author, and broadcasts one delta", async () => {
        const res = await request(ctx.app)
            .post("/api/posts")
            .set(bearer("ana"))
            .field("caption", "  Inven: second notice names both players  ")
            .field("sourceUrl", "https://www.invenglobal.com/datalab/articles/26248")
            .expect(201);
        expect(res.body.post).toMatchObject({
            authorUid: "ana",
            authorName: "User ana",
            caption: "Inven: second notice names both players",
            mediaUrl: null,
            likedBy: [],
            verifiedBy: []
        });
        expect(ctx.events).toEqual([{ channel: "evidence-feed", event: "post-created", data: res.body.post }]);
    });

    it("ignores a client-supplied authorUid (strict schema rejects unknown fields)", async () => {
        const res = await request(ctx.app).post("/api/posts").set(bearer("ana")).field("caption", "c").field("authorUid", "mallory");
        expect(res.status).toBe(400);
        expect(ctx.events).toEqual([]);
    });

    it("stores an image under a server-generated name and serves it", async () => {
        const res = await request(ctx.app)
            .post("/api/posts")
            .set(bearer("ana"))
            .field("caption", "Replay frame")
            .attach("media", PNG_1PX, { filename: "../../evil name.png", contentType: "image/png" })
            .expect(201);
        expect(res.body.post.mediaUrl).toMatch(/^\/media\/[0-9a-f-]{36}\.png$/);
        expect(await readdir(ctx.mediaDir)).toHaveLength(1);
        const img = await request(ctx.app).get(res.body.post.mediaUrl).expect(200);
        expect(img.headers["content-type"]).toBe("image/png");
    });

    it("415 for a non-image media type, 413 above 2 MB, 400 for bad caption or URL", async () => {
        await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", "c")
            .attach("media", Buffer.from("<svg/>"), { filename: "x.svg", contentType: "image/svg+xml" }).expect(415);
        await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", "c")
            .attach("media", Buffer.alloc(2 * 1024 * 1024 + 1), { filename: "big.png", contentType: "image/png" }).expect(413);
        const blank = await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", "   ").expect(400);
        expect(blank.body.details.caption).toBe("Caption is required");
        const js = await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", "c").field("sourceUrl", "javascript:alert(1)").expect(400);
        expect(js.body.details.sourceUrl).toBe("Source must be an http(s) URL");
        expect(await Post.countDocuments()).toBe(0);
        expect(await readdir(ctx.mediaDir)).toHaveLength(0);
    });

    it("still responds 201 when the broadcaster fails (realtime is best-effort)", async () => {
        const original = ctx.events.push;
        ctx.events.push = () => {
            throw new Error("pusher down");
        };
        try {
            await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", "c").expect(201);
        } finally {
            ctx.events.push = original;
        }
    });
});

describe("media cleanup", () => {
    it("removes the stored image when the database write fails", async () => {
        const spy = vi.spyOn(Post, "create").mockRejectedValueOnce(new Error("db down"));
        try {
            await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", "c")
                .attach("media", PNG_1PX, { filename: "a.png", contentType: "image/png" }).expect(500);
        } finally {
            spy.mockRestore();
        }
        expect(await readdir(ctx.mediaDir)).toEqual([]);
    });
});

describe("GET /api/posts", () => {
    it("returns newest first with a bounded limit", async () => {
        for (const caption of ["one", "two", "three"]) {
            await request(ctx.app).post("/api/posts").set(bearer("a")).field("caption", caption).expect(201);
        }
        const res = await request(ctx.app).get("/api/posts?limit=2").expect(200);
        expect(res.body.posts.map((p) => p.caption)).toEqual(["three", "two"]);
        await request(ctx.app).get("/api/posts?limit=500").expect(400);
    });

    it("the feed sort is served by the compound createdAt index", async () => {
        await Post.syncIndexes();
        const plan = await Post.find().sort({ createdAt: -1, _id: -1 }).explain("queryPlanner");
        expect(JSON.stringify(plan)).toContain("createdAt_-1__id_-1");
    });
});

describe("Express 5 error handling", () => {
    it("forwards a rejected async handler to the JSON error handler (no hang, no stack leak)", async () => {
        await mongoose.connection.db.collection("posts").insertOne({ authorUid: 1, caption: null, likedBy: "x", verifiedBy: [], createdAt: "bad", updatedAt: "bad" });
        const res = await request(ctx.app).get("/api/posts").expect(500);
        expect(res.body).toEqual({ error: "Internal server error" });
    });

    it("unknown API routes are JSON 404s", async () => {
        await request(ctx.app).get("/api/nope").expect(404, { error: "Not found" });
    });
});
