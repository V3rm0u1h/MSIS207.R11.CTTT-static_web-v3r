const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../src/app");
const { createStore } = require("../src/db");

const FIXED = new Date("2026-12-18T12:00:00.000Z");
let app;
let db;

beforeEach(() => {
    db = createStore();
    app = createApp({ db, now: () => FIXED });
});

describe("GET /api/messages/:forum", () => {
    it("returns the forum's messages, oldest first", async () => {
        const res = await request(app).get("/api/messages/himass").expect(200);
        assert.equal(res.body.length, 1);
        assert.equal(res.body[0].author, "Tribunal clerk");
    });

    it("an unknown forum is an empty list; a malformed id is 400", async () => {
        assert.deepEqual((await request(app).get("/api/messages/nobody").expect(200)).body, []);
        await request(app).get("/api/messages/..%2Fetc").expect(400);
        await request(app).get("/api/messages/HIMASS").expect(400);
    });
});

describe("POST /api/messages/:forum", () => {
    it("creates a message with a server UUID and timestamp (201)", async () => {
        const res = await request(app).post("/api/messages/tanvuu").send({ author: " TanVuu ", text: " I appeal. " }).expect(201);
        assert.match(res.body.id, /^[0-9a-f-]{36}$/);
        assert.equal(res.body.timestamp, FIXED.toISOString());
        assert.deepEqual({ author: res.body.author, text: res.body.text }, { author: "TanVuu", text: "I appeal." });
        const list = (await request(app).get("/api/messages/tanvuu")).body;
        assert.equal(list.at(-1).id, res.body.id);
    });

    it("the client cannot choose the id or timestamp, or add fields", async () => {
        const res = await request(app).post("/api/messages/himass")
            .send({ author: "x", text: "y", id: "chosen", timestamp: "1999-01-01", role: "admin" }).expect(201);
        assert.notEqual(res.body.id, "chosen");
        assert.equal(res.body.timestamp, FIXED.toISOString());
        assert.equal("role" in res.body, false);
    });

    for (const [name, body] of [
        ["missing text", { author: "a" }],
        ["missing author", { text: "t" }],
        ["blank text", { author: "a", text: "   " }],
        ["object text", { author: "a", text: { $ne: "" } }],
        ["number author", { author: 42, text: "t" }],
        ["array body", ["a"]],
        ["too long", { author: "a", text: "x".repeat(2001) }]
    ]) {
        it(`400 for ${name}`, async () => {
            const res = await request(app).post("/api/messages/himass").send(body).expect(400);
            assert.equal(typeof res.body.error, "string");
        });
    }

    it("400 JSON for malformed JSON", async () => {
        const res = await request(app).post("/api/messages/himass").set("Content-Type", "application/json").send("{oops").expect(400);
        assert.deepEqual(res.body, { error: "Malformed JSON body" });
    });
});

describe("GET /api/time", () => {
    it("returns the server clock, uncached", async () => {
        const res = await request(app).get("/api/time").expect(200);
        assert.deepEqual(res.body, { now: FIXED.getTime() });
        assert.equal(res.headers["cache-control"], "no-store");
    });
});

describe("CORS (slide 27: origin http://localhost:5173)", () => {
    it("allows the Vite origin only", async () => {
        const ok = await request(app).get("/api/time").set("Origin", "http://localhost:5173");
        assert.equal(ok.headers["access-control-allow-origin"], "http://localhost:5173");
        const other = await request(app).get("/api/time").set("Origin", "https://evil.example");
        assert.notEqual(other.headers["access-control-allow-origin"], "https://evil.example");
    });
});
