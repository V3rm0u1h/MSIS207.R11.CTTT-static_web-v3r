// Local stack without cloud keys (demo values only, nothing secret):
//   - local Cloudinary stand-in on :7221 (signed FormData upload, Admin API, delivery)
//   - in-memory MongoDB, local Pusher-protocol server on :6221
//   - API on :4221 with Firebase Admin pointed at the Auth Emulator (:9221)
// Start the emulator separately: `npm run emulators` in the client folder.
import { MongoMemoryServer } from "mongodb-memory-server";
import { createLocalPusher } from "../dev/localPusher.js";
import { createLocalCloudinary } from "../dev/localCloudinary.js";

const PUSHER_PORT = process.env.LOCAL_PUSHER_PORT || "6221";
const STORE_PORT = process.env.LOCAL_STORE_PORT || "7221";
Object.assign(process.env, {
    NODE_ENV: "development",
    PORT: process.env.PORT || "4221",
    FIREBASE_PROJECT_ID: "demo-lab6-hw1",
    FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9221",
    PUSHER_APP_ID: "local",
    PUSHER_KEY: "local-key",
    PUSHER_SECRET: "local-secret",
    PUSHER_CLUSTER: "local",
    PUSHER_HOST: "127.0.0.1",
    PUSHER_PORT,
    PUSHER_USE_TLS: "false",
    // Local Cloudinary stand-in (demo credentials, not secrets).
    CLOUDINARY_CLOUD_NAME: "demo-hw1",
    CLOUDINARY_API_KEY: "local-api-key",
    CLOUDINARY_API_SECRET: "local-api-secret",
    CLOUDINARY_API_BASE: `http://127.0.0.1:${STORE_PORT}`,
    CLOUDINARY_DELIVERY_BASE: `http://127.0.0.1:${STORE_PORT}`
});

try {
    const pusher = createLocalPusher({ port: Number(PUSHER_PORT) });
    await pusher.listen();
    console.log(`Local Pusher on ws://127.0.0.1:${PUSHER_PORT} (stats: /stats)`);
    const cloudinary = createLocalCloudinary({
        port: Number(STORE_PORT),
        cloud: process.env.CLOUDINARY_CLOUD_NAME,
        apiKey: process.env.CLOUDINARY_API_KEY,
        apiSecret: process.env.CLOUDINARY_API_SECRET,
        allowedOrigins: ["http://localhost:5221", "http://127.0.0.1:5221"],
        log: (m) => console.log(`[cloudinary] ${m}`)
    });
    await cloudinary.listen();
    console.log(`Local Cloudinary on ${cloudinary.url()} (stats: /_stats)`);
    const mongod = await MongoMemoryServer.create();
    const { start } = await import("../server.js");
    await start({ uri: mongod.getUri("lab6_feed"), port: Number(process.env.PORT) });
} catch (err) {
    console.error(`dev:stack failed: ${err.message}`);
    process.exit(1);
}
