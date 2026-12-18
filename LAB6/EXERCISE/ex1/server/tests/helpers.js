import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { requireFirebaseUser } from "../src/middleware/auth.js";
import { createStorage } from "../src/config/storage.js";
import { createLocalObjectStore } from "../src/dev/localObjectStore.js";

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

export const STORE_CREDENTIALS = { accessKeyId: "test-access-key", secretAccessKey: "test-secret-key" };

export async function startStore() {
    const store = createLocalObjectStore({ port: 0, bucket: "evidence", credentials: STORE_CREDENTIALS, allowedOrigins: ["http://localhost:5211"] });
    const { port } = await store.listen();
    const endpoint = `http://127.0.0.1:${port}`;
    const storage = createStorage({
        S3_ENDPOINT: endpoint,
        S3_BUCKET: "evidence",
        S3_ACCESS_KEY_ID: STORE_CREDENTIALS.accessKeyId,
        S3_SECRET_ACCESS_KEY: STORE_CREDENTIALS.secretAccessKey,
        MEDIA_PUBLIC_BASE_URL: `${endpoint}/evidence`
    });
    return { store, storage, endpoint };
}

export async function setup() {
    const mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri("lab6_ex1_test"));
    const { store, storage, endpoint } = await startStore();
    const events = [];
    const broadcaster = {
        async trigger(channel, event, data) {
            events.push({ channel, event, data });
        }
    };
    const app = createApp({ authenticate: requireFirebaseUser(async () => fakeAdminAuth), broadcaster, storage });
    return {
        app,
        events,
        store,
        storage,
        endpoint,
        async teardown() {
            await mongoose.disconnect();
            await mongod.stop();
            await store.close();
        }
    };
}

/** What the browser does with a sign response: PUT the bytes straight to storage. */
export function putSigned(signed, body, contentType = signed.headers["Content-Type"]) {
    return fetch(signed.uploadUrl, { method: "PUT", body, headers: { "Content-Type": contentType } });
}

// Smallest valid images (magic bytes + minimal body).
export const PNG_1PX = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
        "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
    "hex"
);
