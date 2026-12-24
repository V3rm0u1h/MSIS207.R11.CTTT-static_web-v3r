import request from "supertest";
import mongoose from "mongoose";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Post } from "../src/models/Post.js";
import { postsRouter } from "../src/routes/posts.js";
import { cloudinarySignRouter } from "../src/routes/cloudinarySign.ts";
import { setup } from "./helpers.js";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT = join(SERVER, "..");

let ctx;
beforeAll(async () => {
    ctx = await setup();
    await Post.init();
});
afterAll(async () => {
    await ctx.teardown();
});

describe("HW1 backend contract: Post schema", () => {
    it("uses timestamps: true (createdAt/updatedAt are Mongoose-managed Dates)", () => {
        expect(Post.schema.get("timestamps")).toBe(true);
        expect(Post.schema.path("createdAt")?.instance).toBe("Date");
        expect(Post.schema.path("updatedAt")?.instance).toBe("Date");
    });

    it("is indexed on { createdAt: -1 } (leading key of the feed index), and the index exists in MongoDB", async () => {
        const declared = Post.schema.indexes().map(([keys]) => keys);
        expect(declared.some((keys) => Object.entries(keys)[0]?.join() === "createdAt,-1")).toBe(true);
        const built = await Post.collection.indexes();
        expect(built.some((ix) => Object.entries(ix.key)[0]?.join() === "createdAt,-1")).toBe(true);
    });

    it("the newest-first feed query is served by that index: IXSCAN, no in-memory SORT", async () => {
        await Post.insertMany(Array.from({ length: 30 }, (_, i) => ({ authorUid: `u${i % 3}`, authorName: "N", caption: `c${i}` })));
        const plan = await Post.find({}).sort({ createdAt: -1, _id: -1 }).limit(20).explain("queryPlanner");
        const winning = JSON.stringify(plan.queryPlanner.winningPlan);
        expect(winning).toContain("IXSCAN");
        expect(winning).not.toMatch(/"stage":"SORT"/);
        const byAuthor = await Post.find({ authorUid: "u1" }).sort({ createdAt: -1, _id: -1 }).limit(20).explain("queryPlanner");
        expect(JSON.stringify(byAuthor.queryPlanner.winningPlan)).not.toMatch(/"stage":"SORT"/);
    });
});

describe("HW1 backend contract: Firebase Bearer auth on every mutation", () => {
    const sentinel = Object.assign((_req, _res, next) => next(), { sentinel: true });
    const mounts = [
        ["/api/v2/posts", postsRouter({ authenticate: sentinel, broadcaster: null, media: null })],
        ["/api/v2/media", cloudinarySignRouter({ verifyFirebaseToken: sentinel, credentials: null })]
    ];
    const mutations = mounts.flatMap(([prefix, router]) =>
        router.stack
            .filter((layer) => layer.route)
            .flatMap((layer) =>
                Object.keys(layer.route.methods)
                    .filter((m) => m !== "get" && m !== "head")
                    .map((method) => ({ method, path: prefix + layer.route.path, first: layer.route.stack[0]?.handle }))
            )
    );

    it("finds every mutating route (posts create, 4 reaction toggles, media sign)", () => {
        expect(mutations.map((m) => `${m.method.toUpperCase()} ${m.path}`).sort()).toEqual(
            [
                "DELETE /api/v2/posts/:id/likes",
                "DELETE /api/v2/posts/:id/verifications",
                "POST /api/v2/media/sign-cloudinary",
                "POST /api/v2/posts/",
                "PUT /api/v2/posts/:id/likes",
                "PUT /api/v2/posts/:id/verifications"
            ].sort()
        );
    });

    it("authenticate is the first handler of each one (runs before validation or any DB call)", () => {
        for (const m of mutations) expect(m.first, `${m.method} ${m.path}`).toBe(sentinel);
    });

    it("each one answers 401 with no token, a non-Bearer scheme, or an invalid token, and writes nothing", async () => {
        const before = await Post.countDocuments();
        const id = new mongoose.Types.ObjectId().toString();
        for (const m of mutations) {
            const path = m.path.replace(":id", id).replace(/\/$/, "");
            for (const auth of [null, "Basic dmFsaWQtYW5hOng=", "Bearer forged-token"]) {
                let req = request(ctx.app)[m.method](path).send({ caption: "x", contentType: "image/png", size: 1 });
                if (auth) req = req.set("Authorization", auth);
                const res = await req;
                expect(res.status, `${m.method} ${path} with ${auth}`).toBe(401);
            }
        }
        expect(await Post.countDocuments()).toBe(before);
        expect(ctx.events).toEqual([]);
    });

    it("the app mounts no other routes: only GET /api/health outside the two routers", () => {
        const direct = ctx.app.router.stack.filter((layer) => layer.route).map((layer) => `${Object.keys(layer.route.methods)} ${layer.route.path}`);
        expect(direct).toEqual(["get /api/health"]);
    });
});

/** Code and manifests only (prose such as README may name what was removed). */
const CODE = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".json", ".html", ".css"]);
const SKIP = new Set(["node_modules", "dist", "test-results", "playwright-report", ".git"]);
function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (SKIP.has(name)) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path, out);
        else if ((CODE.has(extname(name)) || name.startsWith(".env")) && !/compliance\.test\.js$/.test(name)) out.push(path);
    }
    return out;
}

/** Strips block and line comments (not "://" in URLs) so docs that name a removed API don't count. */
function stripComments(source) {
    return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

describe("HW1 legacy purge (whole project: client, API, manifests, lockfiles)", () => {
    const files = walk(PROJECT);
    const offenders = (pattern) => files.filter((f) => pattern.test(stripComments(readFileSync(f, "utf8")))).map((f) => relative(PROJECT, f));

    it("comment stripping keeps URLs and code", () => {
        expect(stripComments('const a = "https://x.herokuapp.com"; // useNewUrlParser\n/* gridfs */ b();')).toBe('const a = "https://x.herokuapp.com"; \n b();');
    });

    it("scans a meaningful file set", () => {
        expect(files.length).toBeGreaterThan(50);
        expect(files.some((f) => f.endsWith(join("server", "package-lock.json")))).toBe(true);
    });

    it("zero GridFS libraries or APIs", () => {
        expect(offenders(/gridfs|GridFSBucket|gridfs-stream|multer-gridfs-storage/i)).toEqual([]);
    });

    it("zero dead *.herokuapp.com endpoints", () => {
        expect(offenders(/herokuapp\.com/i)).toEqual([]);
    });

    it("zero removed Mongoose 5 options and callback-style queries", () => {
        expect(offenders(/useNewUrlParser|useUnifiedTopology|useCreateIndex|useFindAndModify/)).toEqual([]);
        expect(offenders(/\.(find|findOne|findById|save|exec)\([^)]*function\s*\(err/)).toEqual([]);
    });

    it("runtime dependencies stay lean: no multer/GridFS/S3 SDK in production, Firebase Admin v10+", () => {
        const pkg = JSON.parse(readFileSync(join(SERVER, "package.json"), "utf8"));
        const runtime = Object.keys(pkg.dependencies);
        for (const banned of ["multer", "gridfs-stream", "multer-gridfs-storage", "@aws-sdk/client-s3", "form-data", "body-parser"]) expect(runtime).not.toContain(banned);
        expect(Number(/\d+/.exec(pkg.dependencies["firebase-admin"])?.[0])).toBeGreaterThanOrEqual(10);
        expect(Number(/\d+/.exec(pkg.dependencies.express)?.[0])).toBe(5);
        expect(Number(/\d+/.exec(pkg.dependencies.mongoose)?.[0])).toBe(8);
        const client = JSON.parse(readFileSync(join(PROJECT, "package.json"), "utf8"));
        expect(Number(/\d+/.exec(client.dependencies.firebase)?.[0])).toBeGreaterThanOrEqual(10);
        expect(Number(/\d+/.exec(client.dependencies.react)?.[0])).toBe(19);
    });
});
