import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { requireFirebaseUser } from "../src/middleware/auth.js";
import { createCloudinary } from "../src/config/cloudinary.js";
import { createLocalCloudinary } from "../src/dev/localCloudinary.js";
import { v2 as cloudinary } from "cloudinary";

/** Fake firebase-admin Auth: token "valid-<uid>" verifies, anything else throws. */
export const fakeAdminAuth = {
    async verifyIdToken(token) {
        const match = /^valid-([a-z0-9]+)$/.exec(token);
        if (!match) throw new Error("auth/argument-error");
        return { uid: match[1], email: `${match[1]}@example.com`, name: `User ${match[1]}` };
    }
};

export function bearer(uid) {
    return { Authorization: `Bearer valid-${uid}` };
}

export const CLOUD = { cloud: "demo-test", apiKey: "test-api-key", apiSecret: "test-api-secret" };

export async function startCloudinary(options = {}) {
    const stub = createLocalCloudinary({ port: 0, ...CLOUD, allowedOrigins: ["http://localhost:5281"], ...options });
    const { port } = await stub.listen();
    const base = `http://127.0.0.1:${port}`;
    const media = createCloudinary({
        CLOUDINARY_CLOUD_NAME: CLOUD.cloud,
        CLOUDINARY_API_KEY: CLOUD.apiKey,
        CLOUDINARY_API_SECRET: CLOUD.apiSecret,
        CLOUDINARY_API_BASE: base,
        CLOUDINARY_DELIVERY_BASE: base
    });
    return { stub, media, base };
}

/**
 * Test-only signer, shaped like a /sign-cloudinary response, for stand-in
 * tests that need other formats or clocks. Uses the Cloudinary SDK directly.
 */
let seq = 0;
export function signAs(media, { uid = "ana", formats = ["jpg", "png", "webp"], timestamp = Math.round(Date.now() / 1000), publicId } = {}) {
    const { apiKey, apiSecret, algorithm, uploadUrl, cloudName } = media.credentials;
    const id = publicId ?? `${uid}/00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
    const params = { allowed_formats: formats.join(","), folder: "evidence-feed", overwrite: "false", public_id: id, timestamp };
    return {
        signature: cloudinary.utils.api_sign_request(params, apiSecret, algorithm),
        timestamp, folder: "evidence-feed", apiKey, cloudName, ttl: 3600,
        publicId: id, assetId: `evidence-feed/${id}`, allowedFormats: params.allowed_formats, overwrite: false, uploadUrl
    };
}

export async function setup() {
    const mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri("lab6_hw4_test"));
    const { stub, media, base } = await startCloudinary();
    const events = [];
    const broadcaster = {
        async trigger(channel, event, data) {
            events.push({ channel, event, data });
        }
    };
    const app = createApp({ authenticate: requireFirebaseUser(async () => fakeAdminAuth), broadcaster, media });
    return {
        app,
        events,
        stub,
        media,
        base,
        async teardown() {
            await mongoose.disconnect();
            await mongod.stop();
            await stub.close();
        }
    };
}

/** The multipart fields the browser sends for a POST /sign-cloudinary response. */
export function formFields(signed) {
    return {
        api_key: signed.apiKey,
        timestamp: String(signed.timestamp),
        signature: signed.signature,
        folder: signed.folder,
        public_id: signed.publicId,
        allowed_formats: signed.allowedFormats,
        overwrite: signed.overwrite === undefined ? undefined : String(signed.overwrite)
    };
}

/** What the browser does with a sign response: native FormData POST straight to Cloudinary. */
export function uploadSigned(signed, body, { type = "image/png", name = "frame.png", fields = {} } = {}) {
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...formFields(signed), ...fields })) if (v !== undefined) form.append(k, v);
    form.append("file", new Blob([body], { type }), name);
    return fetch(signed.uploadUrl, { method: "POST", body: form });
}

// Smallest valid images (magic bytes + minimal body).
export const PNG_1PX = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
        "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
    "hex"
);

export const JPEG_1PX = Buffer.from(
    "ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbd3ffd9",
    "hex"
);
export const GIF_1PX = Buffer.from("47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b", "hex");
export const HTML_AS_PNG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
