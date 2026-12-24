import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOUD, bearer, setup } from "./helpers.js";

let ctx;
beforeAll(async () => {
    ctx = await setup();
});
afterAll(async () => {
    await ctx.teardown();
});

const sign = (body, headers = bearer("ana")) => request(ctx.app).post("/api/v2/media/sign-cloudinary").set(headers).send(body);

describe("Sprint 2 verification matrix: POST /api/v2/media/sign-cloudinary", () => {
    it("401 without a token, with a non-Bearer scheme, or with a forged token", async () => {
        await request(ctx.app).post("/api/v2/media/sign-cloudinary").send({ contentType: "image/png", size: 10 }).expect(401);
        await sign({ contentType: "image/png", size: 10 }, { Authorization: "Basic dXNlcjpwYXNz" }).expect(401);
        await sign({ contentType: "image/png", size: 10 }, { Authorization: "Bearer forged.token.value" }).expect(401);
    });

    it("400 for oversized files (> 5 MB) with a field message", async () => {
        const res = await sign({ contentType: "image/png", size: 5 * 1024 * 1024 + 1 }).expect(400);
        expect(res.body.details).toEqual({ size: "File must be 5 MB or smaller" });
        await sign({ contentType: "image/png", size: 5 * 1024 * 1024 }).expect(200);
    });

    it("400 for any MIME type outside image/jpeg, image/png, image/webp", async () => {
        for (const contentType of ["image/gif", "image/svg+xml", "text/html", "application/octet-stream", "IMAGE/PNG", ""]) {
            const res = await sign({ contentType, size: 10 }).expect(400);
            expect(res.body.details.contentType).toBe("Only image/jpeg, image/png or image/webp");
        }
    });

    it("400 for malformed bodies (missing/extra fields, wrong types, empty file)", async () => {
        await sign({}).expect(400);
        await sign({ contentType: "image/png" }).expect(400);
        await sign({ contentType: "image/png", size: "10" }).expect(400);
        await sign({ contentType: "image/png", size: 1.5 }).expect(400);
        await sign({ contentType: "image/png", size: 0 }).expect(400);
        await sign({ contentType: "image/png", size: 10, key: "uploads/bob/x.png" }).expect(400);
        await request(ctx.app).post("/api/v2/media/sign-cloudinary").set(bearer("ana")).set("Content-Type", "application/json").send("{bad").expect(400);
    });

    it("200 responses never contain the Cloudinary API secret", async () => {
        const res = await sign({ contentType: "image/webp", size: 1234 }).expect(200);
        expect(JSON.stringify(res.body)).not.toContain(CLOUD.apiSecret);
        expect(res.body.allowedFormats).toBe("jpg,png,webp");
    });
});

describe("Sprint 2 verification matrix: POST /api/v2/posts", () => {
    it("401 without a token", async () => {
        await request(ctx.app).post("/api/v2/posts").send({ caption: "x" }).expect(401);
    });

    it("201 for an authenticated JSON post", async () => {
        await request(ctx.app).post("/api/v2/posts").set(bearer("ana")).send({ caption: "Authenticated" }).expect(201);
    });
});
