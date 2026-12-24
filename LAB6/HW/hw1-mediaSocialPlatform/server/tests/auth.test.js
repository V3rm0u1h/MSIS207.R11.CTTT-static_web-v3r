import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { requireFirebaseUser } from "../src/middleware/auth.js";
import { fakeAdminAuth } from "./helpers.js";

function appWith(resolveAuth) {
    const app = express();
    app.get("/me", requireFirebaseUser(resolveAuth), (req, res) => res.json(req.user));
    return app;
}

describe("requireFirebaseUser", () => {
    it("503 when auth is not configured", async () => {
        await request(appWith(async () => null)).get("/me").expect(503);
    });

    it("401 for missing, malformed or non-Bearer headers without calling the verifier", async () => {
        const verify = vi.fn();
        const app = appWith(async () => ({ verifyIdToken: verify }));
        await request(app).get("/me").expect(401);
        await request(app).get("/me").set("Authorization", "Basic abc").expect(401);
        await request(app).get("/me").set("Authorization", "Bearer a b").expect(401);
        await request(app).get("/me").set("Authorization", "Bearer <script>").expect(401);
        expect(verify).not.toHaveBeenCalled();
    });

    it("sets req.user from the verified claims only", async () => {
        const res = await request(appWith(async () => fakeAdminAuth)).get("/me").set("Authorization", "Bearer valid-ana").expect(200);
        expect(res.body).toEqual({ uid: "ana", name: "User ana" });
    });

    it("401 when verification throws (expired / forged)", async () => {
        await request(appWith(async () => fakeAdminAuth)).get("/me").set("Authorization", "Bearer valid-ANA").expect(401);
    });
});
