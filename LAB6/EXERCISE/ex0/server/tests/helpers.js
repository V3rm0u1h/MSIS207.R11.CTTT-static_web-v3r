import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { requireFirebaseUser } from "../src/middleware/auth.js";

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

export async function setup() {
    const mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri("lab6_test"));
    const mediaDir = await mkdtemp(join(tmpdir(), "lab6-media-test-"));
    const events = [];
    const broadcaster = {
        async trigger(channel, event, data) {
            events.push({ channel, event, data });
        }
    };
    const app = createApp({ authenticate: requireFirebaseUser(async () => fakeAdminAuth), broadcaster, mediaDir });
    return {
        app,
        events,
        mediaDir,
        async teardown() {
            await mongoose.disconnect();
            await mongod.stop();
            await rm(mediaDir, { recursive: true, force: true });
        }
    };
}

// Smallest valid images (magic bytes + minimal body).
export const PNG_1PX = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
        "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
    "hex"
);
