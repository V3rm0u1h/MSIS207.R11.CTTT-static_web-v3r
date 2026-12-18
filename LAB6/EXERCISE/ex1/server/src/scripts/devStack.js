// Local stack without cloud keys (demo values only, nothing secret):
//   - local S3/R2-compatible object store on :7211 (presigned PUT, public GET)
//   - in-memory MongoDB, local Pusher-protocol server on :6211
//   - API on :4211 with Firebase Admin pointed at the Auth Emulator (:9211)
// Start the emulator separately: `npm run emulators` in the client folder.
import { MongoMemoryServer } from "mongodb-memory-server";
import { createLocalPusher } from "../dev/localPusher.js";
import { createLocalObjectStore } from "../dev/localObjectStore.js";

const PUSHER_PORT = process.env.LOCAL_PUSHER_PORT || "6211";
const STORE_PORT = process.env.LOCAL_STORE_PORT || "7211";
Object.assign(process.env, {
    NODE_ENV: "development",
    PORT: process.env.PORT || "4211",
    FIREBASE_PROJECT_ID: "demo-lab6-ex1",
    FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9211",
    PUSHER_APP_ID: "local",
    PUSHER_KEY: "local-key",
    PUSHER_SECRET: "local-secret",
    PUSHER_CLUSTER: "local",
    PUSHER_HOST: "127.0.0.1",
    PUSHER_PORT,
    PUSHER_USE_TLS: "false",
    // Local R2 stand-in (demo credentials, not secrets).
    S3_ENDPOINT: `http://127.0.0.1:${STORE_PORT}`,
    S3_REGION: "auto",
    S3_BUCKET: "evidence",
    S3_ACCESS_KEY_ID: "local-access-key",
    S3_SECRET_ACCESS_KEY: "local-secret-key",
    MEDIA_PUBLIC_BASE_URL: `http://127.0.0.1:${STORE_PORT}/evidence`
});

try {
    const pusher = createLocalPusher({ port: Number(PUSHER_PORT) });
    await pusher.listen();
    console.log(`Local Pusher on ws://127.0.0.1:${PUSHER_PORT} (stats: /stats)`);
    const store = createLocalObjectStore({
        port: Number(STORE_PORT),
        bucket: process.env.S3_BUCKET,
        credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
        allowedOrigins: ["http://localhost:5211", "http://127.0.0.1:5211"],
        log: (m) => console.log(`[store] ${m}`)
    });
    await store.listen();
    console.log(`Local object store on ${store.url}/evidence (stats: /_stats)`);
    const mongod = await MongoMemoryServer.create();
    const { start } = await import("../server.js");
    await start({ uri: mongod.getUri("lab6_feed"), port: Number(process.env.PORT) });
} catch (err) {
    console.error(`dev:stack failed: ${err.message}`);
    process.exit(1);
}
