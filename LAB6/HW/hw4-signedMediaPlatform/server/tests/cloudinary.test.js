import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { v2 as cloudinary } from "cloudinary";
import { CLOUD, GIF_1PX, HTML_AS_PNG, JPEG_1PX, PNG_1PX, signAs, startCloudinary, uploadSigned } from "./helpers.js";
import { createCloudinary } from "../src/config/cloudinary.js";
import { createLocalCloudinary } from "../src/dev/localCloudinary.js";
import { signCloudinaryParams } from "../src/lib/cloudinarySignature.js";

let env;
beforeAll(async () => {
    env = await startCloudinary();
});
afterAll(async () => {
    await env.stub.close();
});

describe("Cloudinary signature", () => {
    it("matches Cloudinary's documented example (SHA-1, sorted params + secret)", () => {
        // https://cloudinary.com/documentation/authentication_signatures — example values
        const params = { eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: "1315060510" };
        expect(signCloudinaryParams(params, "abcd", "sha1")).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
        // The SDK signer the HW4 route uses agrees with the independent implementation.
        expect(cloudinary.utils.api_sign_request(params, "abcd")).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
    });

    it("SDK and independent signer agree on the HW4 parameter set, for SHA-1 and SHA-256", () => {
        const params = { allowed_formats: "jpg,png,webp", folder: "evidence-feed", overwrite: "false", public_id: "ana/x", timestamp: 1798000000 };
        for (const algo of ["sha1", "sha256"]) expect(cloudinary.utils.api_sign_request(params, "s3cret", algo)).toBe(signCloudinaryParams(params, "s3cret", algo));
    });

    it("skips unsigned and empty params, rejects a missing secret", () => {
        const a = signCloudinaryParams({ timestamp: "1", public_id: "x" }, "s");
        expect(signCloudinaryParams({ timestamp: "1", public_id: "x", api_key: "k", file: "f", folder: "" }, "s")).toBe(a);
        expect(() => signCloudinaryParams({}, "")).toThrow(TypeError);
    });

    it("createCloudinary is null without every credential, so nothing can sign with an undefined secret", () => {
        const base = { CLOUDINARY_CLOUD_NAME: "c", CLOUDINARY_API_KEY: "k", CLOUDINARY_API_SECRET: "s" };
        expect(createCloudinary(base)?.credentials).toMatchObject({ cloudName: "c", apiKey: "k", algorithm: "sha1" });
        for (const missing of Object.keys(base)) expect(createCloudinary({ ...base, [missing]: "" })).toBeNull();
        expect(() => createCloudinary({ ...base, CLOUDINARY_SIGNATURE_ALGORITHM: "md5" })).toThrow(TypeError);
    });
});

describe("local Cloudinary stand-in enforces the signed parameters", () => {
    it("accepts the exact signed upload and stores it under evidence-feed/<public_id>", async () => {
        const signed = signAs(env.media);
        const res = await uploadSigned(signed, PNG_1PX);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body).toMatchObject({ public_id: signed.assetId, format: "png", bytes: PNG_1PX.length, width: 1, height: 1 });
        expect(body.secure_url.startsWith(env.media.deliveryPrefix)).toBe(true);
        const img = await fetch(body.secure_url);
        expect(img.headers.get("content-type")).toBe("image/png");
    });

    it("rejects a tampered public_id, folder, allowed_formats or overwrite (Invalid Signature)", async () => {
        for (const fields of [{ public_id: "bob/hijack" }, { folder: "public" }, { allowed_formats: "jpg,png,webp,gif" }, { overwrite: "true" }]) {
            const res = await uploadSigned(signAs(env.media), PNG_1PX, { fields });
            expect(res.status).toBe(401);
            expect((await res.json()).error.message).toBe("Invalid Signature");
        }
    });

    it("rejects formats outside allowed_formats by the real bytes, and non-images", async () => {
        const gif = await uploadSigned(signAs(env.media), GIF_1PX, { type: "image/png", name: "x.png" });
        expect(gif.status).toBe(400);
        expect((await gif.json()).error.message).toBe("Image format gif not allowed");
        const svg = await uploadSigned(signAs(env.media), HTML_AS_PNG);
        expect((await svg.json()).error.message).toBe("Invalid image file");
        expect((await uploadSigned(signAs(env.media, { formats: ["jpg"] }), PNG_1PX)).status).toBe(400);
        expect((await uploadSigned(signAs(env.media, { formats: ["jpg"] }), JPEG_1PX, { type: "image/jpeg", name: "a.jpg" })).status).toBe(200);
    });

    it("honours the 1-hour TTL: valid at 3599 s, stale after 3600 s", async () => {
        let clock = Date.now();
        const stub = createLocalCloudinary({ port: 0, ...CLOUD, now: () => clock });
        const { port } = await stub.listen();
        const base = `http://127.0.0.1:${port}`;
        const media = createCloudinary({ CLOUDINARY_CLOUD_NAME: CLOUD.cloud, CLOUDINARY_API_KEY: CLOUD.apiKey, CLOUDINARY_API_SECRET: CLOUD.apiSecret, CLOUDINARY_API_BASE: base, CLOUDINARY_DELIVERY_BASE: base });
        const timestamp = Math.floor(clock / 1000);
        clock = (timestamp + 3599) * 1000;
        expect((await uploadSigned(signAs(media, { timestamp }), PNG_1PX)).status).toBe(200);
        clock = (timestamp + 3601) * 1000;
        const res = await uploadSigned(signAs(media, { timestamp }), PNG_1PX);
        expect(res.status).toBe(401);
        expect((await res.json()).error.message).toMatch(/Stale request/);
        await stub.close();
    });

    it("a replayed signature cannot create a second asset (bound public_id + overwrite=false)", async () => {
        const signed = signAs(env.media);
        const first = await (await uploadSigned(signed, PNG_1PX)).json();
        const before = env.stub.resources.size;
        const replay = await (await uploadSigned(signed, JPEG_1PX, { type: "image/jpeg", name: "other.jpg" })).json();
        expect(env.stub.resources.size).toBe(before);
        expect(replay).toMatchObject({ public_id: first.public_id, format: "png", version: first.version });
    });

    it("rejects a wrong API key or a forged secret", async () => {
        expect((await uploadSigned(signAs(env.media), PNG_1PX, { fields: { api_key: "other" } })).status).toBe(401);
        const forged = createCloudinary({ CLOUDINARY_CLOUD_NAME: CLOUD.cloud, CLOUDINARY_API_KEY: CLOUD.apiKey, CLOUDINARY_API_SECRET: "guess", CLOUDINARY_API_BASE: env.base, CLOUDINARY_DELIVERY_BASE: env.base });
        expect((await uploadSigned(signAs(forged), PNG_1PX)).status).toBe(401);
    });

    it("Admin API needs Basic credentials; getResource/deleteResource round-trip", async () => {
        const signed = signAs(env.media);
        await uploadSigned(signed, PNG_1PX);
        const id = signed.assetId;
        expect(await env.media.getResource(id)).toMatchObject({ public_id: id, format: "png" });
        expect((await fetch(`${env.base}/v1_1/${CLOUD.cloud}/resources/image/upload/${id}`)).status).toBe(401);
        await env.media.deleteResource(id);
        expect(await env.media.getResource(id)).toBeNull();
    });

    it("CORS preflight only for the allowed browser origin", async () => {
        const ok = await fetch(`${env.base}/v1_1/${CLOUD.cloud}/image/upload`, { method: "OPTIONS", headers: { Origin: "http://localhost:5281", "Access-Control-Request-Method": "POST" } });
        expect(ok.status).toBe(204);
        const evil = await fetch(`${env.base}/v1_1/${CLOUD.cloud}/image/upload`, { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
        expect(evil.status).toBe(403);
    });
});
