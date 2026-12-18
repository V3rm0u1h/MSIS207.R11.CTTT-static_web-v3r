import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { HTML_AS_PNG, JPEG_HEAD, PNG_1PX } from "./fixtures.js";
import { bearer, putSigned, setup } from "./helpers.js";

let ctx;
beforeAll(async () => {
    ctx = await setup();
});
afterAll(async () => {
    await ctx.teardown();
});
beforeEach(async () => {
    await Post.deleteMany({});
    ctx.store.objects.clear();
});

const SRC = join(import.meta.dirname, "..", "src");
function walk(dir) {
    return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
}
const serverCode = walk(SRC).map((f) => ({ f, text: readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "") }));

describe("slide 1.2: Express 5 + Mongoose 8 hygiene", () => {
    it("no legacy connect options, no GridFS, connect is awaited", () => {
        expect(serverCode.filter(({ text }) => /useNewUrlParser|useUnifiedTopology|gridfs|GridFSBucket/i.test(text)).map((x) => x.f)).toEqual([]);
        expect(readFileSync(join(SRC, "server.js"), "utf8")).toMatch(/await mongoose\.connect\(uri\);/);
    });

    it("installed multer is >= 2.3.0 (GHSA-qvfw-j98x-7q72) and every multer instance has a fileSize limit", () => {
        const pkg = createRequire(import.meta.url)("multer/package.json");
        const [major, minor] = pkg.version.split(".").map(Number);
        expect(major > 2 || (major === 2 && minor >= 3)).toBe(true);
        for (const { f, text } of serverCode.filter(({ text }) => /multer\(\{/.test(text))) {
            expect(text, f).toMatch(/limits:\s*\{[^}]*fileSize: MAX_MEDIA_BYTES/);
        }
    });

    it("Post schema has authorUid, mediaUrl, caption and timestamps", async () => {
        const doc = await Post.create({ authorUid: "ana", authorName: "Ana", caption: "c", mediaUrl: "https://cdn.example/a.png" });
        expect(doc.createdAt).toBeInstanceOf(Date);
        expect(doc.updatedAt).toBeInstanceOf(Date);
        expect(Post.schema.path("authorUid").isRequired).toBe(true);
        expect(Post.schema.path("caption").isRequired).toBe(true);
        expect(Post.schema.path("mediaUrl")).toBeDefined();
    });

    it("both feed queries are served by compound indexes (IXSCAN, no in-memory SORT)", async () => {
        await Post.syncIndexes();
        // Realistic spread so the planner's choice is meaningful (an empty
        // collection makes candidate plans tie).
        await Post.insertMany(
            Array.from({ length: 200 }, (_, i) => ({ authorUid: `u${i % 20}`, authorName: "U", caption: `c${i}` }))
        );
        const global = JSON.stringify(await Post.find().sort({ createdAt: -1, _id: -1 }).explain("queryPlanner"));
        expect(global).toContain("createdAt_-1__id_-1");
        const byAuthor = JSON.stringify(await Post.find({ authorUid: "u3" }).sort({ createdAt: -1, _id: -1 }).explain("queryPlanner"));
        expect(byAuthor).toContain("authorUid_1_createdAt_-1__id_-1");
        expect(byAuthor).not.toContain('"stage":"SORT"');
    });

    it("GET /api/v2/posts?author= filters by author", async () => {
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "a" }).expect(201);
        await request(ctx.app).post("/api/v2/posts").set(bearer("bob")).send({ caption: "b" }).expect(201);
        const res = await request(ctx.app).get("/api/v2/posts?author=bob").expect(200);
        expect(res.body.posts.map((p) => p.caption)).toEqual(["b"]);
        await request(ctx.app).get("/api/v2/posts?author=$ne").expect(400);
    });
});

describe("slide 1.2: signing bounds", () => {
    it("refuses to sign longer than 300 s", () => {
        expect(() => ctx.storage.signPut({ key: "uploads/a/x.png", contentType: "image/png", size: 1, expiresIn: 301 })).toThrow(RangeError);
        expect(() => ctx.storage.signPut({ key: "uploads/a/x.png", contentType: "image/png", size: 1, expiresIn: 0 })).toThrow(RangeError);
    });
});

describe("magic-byte validation of direct uploads", () => {
    it("a script uploaded as image/png is rejected at POST /posts and deleted from storage", async () => {
        const signed = await request(ctx.app).post("/api/v2/media/sign").set(bearer("ana")).send({ contentType: "image/png", size: HTML_AS_PNG.length }).expect(201);
        expect((await putSigned(signed.body, HTML_AS_PNG)).status).toBe(200); // storage only checks the signature
        const res = await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "c", mediaKey: signed.body.key }).expect(400);
        expect(res.body.details.mediaKey).toBe("The uploaded file is not a valid JPEG, PNG or WebP image");
        expect(ctx.store.objects.has(signed.body.key)).toBe(false);
        expect(await Post.countDocuments()).toBe(0);
    });

    it("a real JPEG signed as image/png is rejected (declared type must match the bytes)", async () => {
        const signed = await request(ctx.app).post("/api/v2/media/sign").set(bearer("ana")).send({ contentType: "image/png", size: JPEG_HEAD.length }).expect(201);
        await putSigned(signed.body, JPEG_HEAD);
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "c", mediaKey: signed.body.key }).expect(400);
    });
});

describe("POST /api/v2/media/upload (multer fallback)", () => {
    it("401 without a token, before multer buffers anything", async () => {
        await request(ctx.app).post("/api/v2/media/upload").attach("media", PNG_1PX, "a.png").expect(401);
    });

    it("stores by sniffed type, ignoring the declared MIME and file name", async () => {
        const res = await request(ctx.app)
            .post("/api/v2/media/upload")
            .set(bearer("ana"))
            .attach("media", PNG_1PX, { filename: "../../x.exe", contentType: "application/octet-stream" })
            .expect(201);
        expect(res.body).toMatchObject({ contentType: "image/png" });
        expect(res.body.key).toMatch(/^uploads\/ana\/[0-9a-f-]{36}\.png$/);
        expect(ctx.store.objects.get(res.body.key)?.contentType).toBe("image/png");
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "fallback", mediaKey: res.body.key }).expect(201);
    });

    it("415 for disguised non-images, 413 above 5 MB, 400 for extra files or fields", async () => {
        await request(ctx.app).post("/api/v2/media/upload").set(bearer("a")).attach("media", HTML_AS_PNG, { filename: "x.png", contentType: "image/png" }).expect(415);
        const big = Buffer.concat([PNG_1PX, Buffer.alloc(5 * 1024 * 1024)]);
        await request(ctx.app).post("/api/v2/media/upload").set(bearer("a")).attach("media", big, { filename: "big.png", contentType: "image/png" }).expect(413);
        await request(ctx.app).post("/api/v2/media/upload").set(bearer("a")).attach("media", PNG_1PX, "a.png").attach("media", PNG_1PX, "b.png").expect(400);
        await request(ctx.app).post("/api/v2/media/upload").set(bearer("a")).field("caption", "x").attach("media", PNG_1PX, "a.png").expect(400);
        await request(ctx.app).post("/api/v2/media/upload").set(bearer("a")).send({}).expect(400);
        expect(ctx.store.objects.size).toBe(0);
    });
});
