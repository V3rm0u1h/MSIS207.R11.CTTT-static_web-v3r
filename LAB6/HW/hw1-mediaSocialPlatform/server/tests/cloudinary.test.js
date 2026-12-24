import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOUD, GIF_1PX, HTML_AS_PNG, JPEG_1PX, PNG_1PX, startCloudinary, uploadSigned } from "./helpers.js";
import { createCloudinary, SIGNED_UPLOAD_TTL_S } from "../src/config/cloudinary.js";
import { createLocalCloudinary } from "../src/dev/localCloudinary.js";
import { signCloudinaryParams } from "../src/lib/cloudinarySignature.js";

let env;
beforeAll(async () => {
    env = await startCloudinary();
});
afterAll(async () => {
    await env.stub.close();
});

let n = 0;
const sign = (formats = ["jpg", "png", "webp"]) => env.media.signUpload({ publicId: `evidence/ana/00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, allowedFormats: formats });

describe("Cloudinary signature", () => {
    it("matches Cloudinary's documented example (SHA-1, sorted params + secret)", () => {
        // https://cloudinary.com/documentation/authentication_signatures — example values
        const sig = signCloudinaryParams({ eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: "1315060510" }, "abcd", "sha1");
        expect(sig).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
    });

    it("skips unsigned and empty params, rejects a missing secret", () => {
        const a = signCloudinaryParams({ timestamp: "1", public_id: "x" }, "s");
        expect(signCloudinaryParams({ timestamp: "1", public_id: "x", api_key: "k", file: "f", folder: "" }, "s")).toBe(a);
        expect(() => signCloudinaryParams({}, "")).toThrow(TypeError);
    });

    it("signed fields never contain the API secret, and expire after 300 s", () => {
        const signed = sign();
        expect(JSON.stringify(signed)).not.toContain(CLOUD.apiSecret);
        expect(Object.keys(signed.fields).sort()).toEqual(["allowed_formats", "api_key", "overwrite", "public_id", "signature", "timestamp"]);
        const ttl = (Date.parse(signed.expiresAt) - Date.now()) / 1000;
        expect(ttl).toBeGreaterThan(SIGNED_UPLOAD_TTL_S - 5);
        expect(ttl).toBeLessThanOrEqual(SIGNED_UPLOAD_TTL_S);
    });
});

describe("local Cloudinary stand-in enforces the signed parameters", () => {
    it("accepts the exact signed upload and returns the resource", async () => {
        const signed = sign();
        const res = await uploadSigned(signed, PNG_1PX);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body).toMatchObject({ public_id: signed.fields.public_id, format: "png", bytes: PNG_1PX.length, width: 1, height: 1 });
        expect(body.secure_url.startsWith(env.media.deliveryPrefix)).toBe(true);
        const img = await fetch(body.secure_url);
        expect(img.headers.get("content-type")).toBe("image/png");
    });

    it("rejects a tampered public_id or allowed_formats (Invalid Signature)", async () => {
        for (const fields of [{ public_id: "evidence/bob/hijack" }, { allowed_formats: "jpg,png,webp,gif" }, { overwrite: "true" }]) {
            const res = await uploadSigned(sign(), PNG_1PX, { fields });
            expect(res.status).toBe(401);
            expect((await res.json()).error.message).toBe("Invalid Signature");
        }
    });

    it("rejects formats outside allowed_formats by the real bytes, and non-images", async () => {
        const gif = await uploadSigned(sign(), GIF_1PX, { type: "image/png", name: "x.png" });
        expect(gif.status).toBe(400);
        expect((await gif.json()).error.message).toBe("Image format gif not allowed");
        const svg = await uploadSigned(sign(), HTML_AS_PNG);
        expect((await svg.json()).error.message).toBe("Invalid image file");
        const jpgOnly = await uploadSigned(sign(["jpg"]), PNG_1PX);
        expect(jpgOnly.status).toBe(400);
        expect((await uploadSigned(sign(["jpg"]), JPEG_1PX, { type: "image/jpeg", name: "a.jpg" })).status).toBe(200);
    });

    it("rejects a signature older than our 300 s window (Cloudinary's 1 h rule on a back-dated timestamp)", async () => {
        let clock = Date.now();
        const stub = createLocalCloudinary({ port: 0, ...CLOUD, now: () => clock });
        const { port } = await stub.listen();
        const base = `http://127.0.0.1:${port}`;
        const media = createCloudinary(
            { CLOUDINARY_CLOUD_NAME: CLOUD.cloud, CLOUDINARY_API_KEY: CLOUD.apiKey, CLOUDINARY_API_SECRET: CLOUD.apiSecret, CLOUDINARY_API_BASE: base, CLOUDINARY_DELIVERY_BASE: base },
            { now: () => clock }
        );
        const signed = media.signUpload({ publicId: "evidence/ana/00000000-0000-4000-8000-0000000000ff", allowedFormats: ["png"] });
        clock += 299_000;
        expect((await uploadSigned(signed, PNG_1PX)).status).toBe(200);
        const late = media.signUpload({ publicId: "evidence/ana/00000000-0000-4000-8000-0000000000fe", allowedFormats: ["png"] });
        clock += 301_000;
        const res = await uploadSigned(late, PNG_1PX);
        expect(res.status).toBe(401);
        expect((await res.json()).error.message).toMatch(/Stale request/);
        await stub.close();
    });

    it("rejects a wrong API key or a forged secret", async () => {
        const res = await uploadSigned(sign(), PNG_1PX, { fields: { api_key: "other" } });
        expect(res.status).toBe(401);
        const forged = createCloudinary({ CLOUDINARY_CLOUD_NAME: CLOUD.cloud, CLOUDINARY_API_KEY: CLOUD.apiKey, CLOUDINARY_API_SECRET: "guess", CLOUDINARY_API_BASE: env.base, CLOUDINARY_DELIVERY_BASE: env.base });
        const f = forged.signUpload({ publicId: "evidence/ana/00000000-0000-4000-8000-0000000000aa", allowedFormats: ["png"] });
        expect((await uploadSigned(f, PNG_1PX)).status).toBe(401);
    });

    it("Admin API needs Basic credentials; getResource/deleteResource round-trip", async () => {
        const signed = sign();
        await uploadSigned(signed, PNG_1PX);
        const id = signed.fields.public_id;
        expect(await env.media.getResource(id)).toMatchObject({ public_id: id, format: "png" });
        expect((await fetch(`${env.base}/v1_1/${CLOUD.cloud}/resources/image/upload/${id}`)).status).toBe(401);
        await env.media.deleteResource(id);
        expect(await env.media.getResource(id)).toBeNull();
    });

    it("CORS preflight only for the allowed browser origin", async () => {
        const ok = await fetch(`${env.base}/v1_1/${CLOUD.cloud}/image/upload`, { method: "OPTIONS", headers: { Origin: "http://localhost:5221", "Access-Control-Request-Method": "POST" } });
        expect(ok.status).toBe(204);
        const evil = await fetch(`${env.base}/v1_1/${CLOUD.cloud}/image/upload`, { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
        expect(evil.status).toBe(403);
    });
});
