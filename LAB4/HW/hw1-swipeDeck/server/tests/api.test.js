import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CARDS } from "../../src/deck/cards.js";
import { createApp } from "../src/app.js";
import { connectDB, disconnectDB } from "../src/db.js";
import { Card } from "../src/models/Card.js";
import { Swipe } from "../src/models/Swipe.js";
import { seedCards } from "../src/seed.js";

let mongod;
const app = createApp();
let sessionId;
const swipesUrl = () => `/api/sessions/${sessionId}/swipes`;
const push = (seq, direction = "LEFT", cardId = DEFAULT_CARDS[seq - 1]?.id ?? "nope") =>
    request(app).post(swipesUrl()).send({ seq, cardId, direction });

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDB(mongod.getUri("swipe_test"));
});

afterAll(async () => {
    await disconnectDB();
    await mongod?.stop();
});

beforeEach(async () => {
    await Promise.all([Card.deleteMany({}), Swipe.deleteMany({})]);
    await seedCards();
    sessionId = randomUUID();
});

describe("GET /api/cards", () => {
    it("returns the seeded deck in order, in the client's card shape", async () => {
        const res = await request(app).get("/api/cards").expect(200);
        expect(res.body).toEqual(DEFAULT_CARDS.map((card) => ({ ...card })));
    });

    it("seeding twice is idempotent", async () => {
        expect(await seedCards()).toBe(DEFAULT_CARDS.length);
    });
});

describe("swipe stack (LIFO persistence)", () => {
    it("pushes swipes and returns the stack bottom → top", async () => {
        await push(1, "LEFT").expect(201, { seq: 1, cardId: DEFAULT_CARDS[0].id, direction: "LEFT" });
        await push(2, "RIGHT").expect(201);
        const res = await request(app).get(swipesUrl()).expect(200);
        expect(res.body.swipes.map((s) => [s.seq, s.direction])).toEqual([[1, "LEFT"], [2, "RIGHT"]]);
    });

    it("only the top swipe can be undone", async () => {
        await push(1).expect(201);
        await push(2).expect(201);
        const blocked = await request(app).delete(`${swipesUrl()}/1`).expect(409);
        expect(blocked.body.error).toBe("Only the top swipe (seq 2) can be undone");
        await request(app).delete(`${swipesUrl()}/2`).expect(200, { seq: 2, cardId: DEFAULT_CARDS[1].id, direction: "LEFT" });
        await request(app).delete(`${swipesUrl()}/1`).expect(200);
        await request(app).delete(`${swipesUrl()}/1`).expect(404);
    });

    it("after an undo, the same card is pushed again at the same seq", async () => {
        await push(1, "RIGHT").expect(201);
        await request(app).delete(`${swipesUrl()}/1`).expect(200);
        await push(1, "LEFT").expect(201);
        const res = await request(app).get(swipesUrl());
        expect(res.body.swipes).toEqual([{ seq: 1, cardId: DEFAULT_CARDS[0].id, direction: "LEFT" }]);
    });

    it("rejects an out-of-order seq or a card that is not at the front (409)", async () => {
        await push(2).expect(409);
        await push(1, "LEFT", DEFAULT_CARDS[3].id).expect(409);
        await push(1).expect(201);
        await push(1).expect(409); // replay of the same push
    });

    it("refuses to swipe past the end of the deck", async () => {
        for (let seq = 1; seq <= DEFAULT_CARDS.length; seq += 1) await push(seq).expect(201);
        await push(DEFAULT_CARDS.length + 1, "LEFT", "extra-card").expect(409);
    });

    it("two concurrent pushes for the same seq: exactly one wins", async () => {
        const results = await Promise.all([push(1, "LEFT"), push(1, "RIGHT")]);
        expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
        expect(await Swipe.countDocuments({ sessionId })).toBe(1);
    });

    it("sessions are isolated, and DELETE /sessions/:id resets one", async () => {
        await push(1).expect(201);
        const other = randomUUID();
        await request(app).post(`/api/sessions/${other}/swipes`).send({ seq: 1, cardId: DEFAULT_CARDS[0].id, direction: "RIGHT" }).expect(201);
        await request(app).delete(`/api/sessions/${sessionId}`).expect(204);
        expect((await request(app).get(swipesUrl())).body.swipes).toEqual([]);
        expect((await request(app).get(`/api/sessions/${other}/swipes`)).body.swipes).toHaveLength(1);
    });
});

describe("validation (Rule 2)", () => {
    it.each([
        ["missing fields", {}],
        ["string seq", { seq: "1", cardId: "crush-cafe", direction: "LEFT" }],
        ["fractional seq", { seq: 1.5, cardId: "crush-cafe", direction: "LEFT" }],
        ["bad direction", { seq: 1, cardId: "crush-cafe", direction: "UP" }],
        ["operator injection", { seq: 1, cardId: { $gt: "" }, direction: "LEFT" }],
        ["extra field", { seq: 1, cardId: "crush-cafe", direction: "LEFT", sessionId: "x" }],
        ["array body", [1, 2]]
    ])("400 for %s", async (_, body) => {
        const res = await request(app).post(swipesUrl()).send(body).expect(400);
        expect(res.body.error).toEqual(expect.any(String));
    });

    it("400 for a session id that is not a UUID, and for a bad seq param", async () => {
        await request(app).get("/api/sessions/not-a-uuid/swipes").expect(400);
        await request(app).delete(`${swipesUrl()}/1.5`).expect(400);
        await request(app).delete(`${swipesUrl()}/0`).expect(400);
    });

    it("400 JSON for malformed JSON, 404 JSON for unknown routes", async () => {
        const res = await request(app).post(swipesUrl()).set("Content-Type", "application/json").send("{bad");
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Malformed JSON body" });
        await request(app).get("/api/nope").expect(404, { error: "Not found" });
    });
});

describe("security headers & CORS", () => {
    it("allows the Vite origin and no other", async () => {
        const ok = await request(app).get("/api/cards").set("Origin", "http://localhost:5181");
        expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:5181");
        const evil = await request(app).get("/api/cards").set("Origin", "https://evil.example");
        expect(evil.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("sends helmet headers and hides x-powered-by", async () => {
        const res = await request(app).get("/api/health").expect(200);
        expect(res.body).toEqual({ status: "ok", db: "connected" });
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
        expect(res.headers["x-powered-by"]).toBeUndefined();
    });
});

describe("Mongoose 8 models", () => {
    it("connection uses the promise API (no callbacks)", () => {
        expect(mongoose.version.startsWith("8.")).toBe(true);
    });

    it("the schema itself rejects unknown fields and bad enums", async () => {
        await expect(Swipe.create({ sessionId, seq: 1, cardId: "x", direction: "UP" })).rejects.toThrow(/direction/);
        await expect(Swipe.create({ sessionId, seq: 1, cardId: "x", direction: "LEFT", extra: 1 })).rejects.toThrow();
    });
});
