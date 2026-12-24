import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v2 as cloudinary } from "cloudinary";
import { createApp } from "../src/app.js";
import { requireFirebaseUser } from "../src/middleware/auth.js";
import { SIGNATURE_TTL_S } from "../src/routes/cloudinarySign.ts";
import { signCloudinaryParams } from "../src/lib/cloudinarySignature.js";
import { CLOUD, PNG_1PX, JPEG_1PX, bearer, fakeAdminAuth, formFields, setup, uploadSigned } from "./helpers.js";

let ctx;
beforeAll(async () => {
    ctx = await setup();
});
afterAll(async () => {
    await ctx.teardown();
});
beforeEach(() => ctx.stub.resources.clear());

const BODY = { contentType: "image/png", size: PNG_1PX.length };
const sign = (headers = bearer("ana")) => request(ctx.app).post("/api/v2/media/sign-cloudinary").set(headers).send(BODY);

describe("HW4 contract: POST /api/v2/media/sign-cloudinary", () => {
    it("zero-trust: 401 for a missing, non-Bearer or unverifiable token, before anything is signed", async () => {
        for (const headers of [{}, { Authorization: "Basic dmFsaWQtYW5hOng=" }, { Authorization: "Bearer forged.token" }, { Authorization: "Bearer valid-" }]) {
            const res = await sign(headers).expect(401);
            expect(res.body).not.toHaveProperty("signature");
        }
    });

    it("returns the contract fields with folder 'evidence-feed' and ttl 3600, and never the secret", async () => {
        const before = Math.round(Date.now() / 1000);
        const res = await sign().expect(200);
        expect(Object.keys(res.body)).toEqual(expect.arrayContaining(["signature", "timestamp", "folder", "apiKey", "cloudName", "ttl"]));
        expect(res.body).toMatchObject({ folder: "evidence-feed", apiKey: CLOUD.apiKey, cloudName: CLOUD.cloud, ttl: 3600 });
        expect(SIGNATURE_TTL_S).toBe(3600);
        expect(res.body.timestamp).toBeGreaterThanOrEqual(before - 1);
        expect(res.body.timestamp).toBeLessThanOrEqual(Math.round(Date.now() / 1000) + 1);
        expect(Date.parse(res.body.expiresAt) / 1000 - res.body.timestamp).toBe(3600);
        expect(res.headers["cache-control"]).toBe("no-store");
        expect(JSON.stringify(res.body)).not.toContain(CLOUD.apiSecret);
    });

    it("the signature covers exactly the fields the browser sends (checked by an independent signer)", async () => {
        const { body } = await sign().expect(200);
        const { signature, api_key: _key, ...signedFields } = formFields(body);
        expect(signature).toBe(signCloudinaryParams(signedFields, CLOUD.apiSecret, "sha1"));
        expect(signedFields).toEqual({ timestamp: String(body.timestamp), folder: "evidence-feed", public_id: body.publicId, allowed_formats: "jpg,png,webp", overwrite: "false" });
    });

    it("each signature is bound to one asset of the caller: a replay adds nothing", async () => {
        const { body } = await sign().expect(200);
        expect(body.publicId.startsWith("ana/")).toBe(true);
        expect((await uploadSigned(body, PNG_1PX)).status).toBe(200);
        await uploadSigned(body, JPEG_1PX, { type: "image/jpeg", name: "b.jpg" });
        await uploadSigned(body, PNG_1PX);
        expect([...ctx.stub.resources.keys()]).toEqual([body.assetId]);
    });

    it("unconfigured storage answers 503 to a verified caller and never signs with an undefined secret", async () => {
        const app = createApp({ authenticate: requireFirebaseUser(async () => fakeAdminAuth), media: null });
        await request(app).post("/api/v2/media/sign-cloudinary").send(BODY).expect(401);
        const res = await request(app).post("/api/v2/media/sign-cloudinary").set(bearer("ana")).send(BODY).expect(503);
        expect(res.body).not.toHaveProperty("signature");
    });
});

describe("HW4 route source rules", () => {
    const source = readFileSync(new URL("../src/routes/cloudinarySign.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    it("reads no secret from process.env and uses no non-null assertion (credentials arrive validated, by injection)", () => {
        expect(source).not.toMatch(/process\.env/);
        expect(source).not.toMatch(/[\w)\]]!(?!=)/);
        expect(source).not.toMatch(/\bany\b|@ts-ignore|@ts-expect-error/);
    });
    it("leaves no console output in the route", () => {
        expect(source).not.toMatch(/console\./);
    });
});

describe("why the contract code was hardened (evidence for AI_AUDIT_FAILURE_4 spec notes)", () => {
    it("contract signature over { timestamp, folder } only can be replayed for unlimited new assets of the signer's choosing", async () => {
        const timestamp = Math.round(Date.now() / 1000);
        const signature = cloudinary.utils.api_sign_request({ timestamp, folder: "evidence-feed" }, CLOUD.apiSecret);
        const contractResponse = { signature, timestamp, folder: "evidence-feed", apiKey: CLOUD.apiKey, uploadUrl: ctx.media.credentials.uploadUrl };
        for (let i = 0; i < 3; i += 1) expect((await uploadSigned(contractResponse, PNG_1PX)).status).toBe(200);
        // No public_id is signed, so each replay gets a fresh random id: three assets from one signature.
        expect(ctx.stub.resources.size).toBe(3);
    });

    it("contract `process.env.CLOUDINARY_API_SECRET!` with the variable unset signs with the string 'undefined', which anyone can compute", () => {
        const params = { timestamp: 1798000000, folder: "evidence-feed" };
        const sdk = cloudinary.utils.api_sign_request(params, undefined);
        const attacker = createHash("sha1").update("folder=evidence-feed&timestamp=1798000000undefined").digest("hex");
        expect(sdk).toBe(attacker);
    });
});
