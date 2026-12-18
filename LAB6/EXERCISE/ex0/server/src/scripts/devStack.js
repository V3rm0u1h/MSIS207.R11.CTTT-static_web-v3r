// Local stack without cloud keys (demo values only, nothing secret):
//   - in-memory MongoDB, local Pusher-protocol server on :6201
//   - API on :4201 with Firebase Admin pointed at the Auth Emulator (:9201)
// Start the emulator separately: `npm run emulators` in the client folder.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createLocalPusher } from "../dev/localPusher.js";

const PUSHER_PORT = process.env.LOCAL_PUSHER_PORT || "6201";
Object.assign(process.env, {
    NODE_ENV: "development",
    PORT: process.env.PORT || "4201",
    FIREBASE_PROJECT_ID: "demo-lab6",
    FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9201",
    PUSHER_APP_ID: "local",
    PUSHER_KEY: "local-key",
    PUSHER_SECRET: "local-secret",
    PUSHER_CLUSTER: "local",
    PUSHER_HOST: "127.0.0.1",
    PUSHER_PORT,
    PUSHER_USE_TLS: "false",
    MEDIA_DIR: process.env.MEDIA_DIR || (await mkdtemp(join(tmpdir(), "lab6-media-")))
});

try {
    const pusher = createLocalPusher({ port: Number(PUSHER_PORT) });
    await pusher.listen();
    console.log(`Local Pusher on ws://127.0.0.1:${PUSHER_PORT} (stats: /stats)`);
    const mongod = await MongoMemoryServer.create();
    const { start } = await import("../server.js");
    await start({ uri: mongod.getUri("lab6_feed"), port: Number(process.env.PORT) });
} catch (err) {
    console.error(`dev:stack failed: ${err.message}`);
    process.exit(1);
}
