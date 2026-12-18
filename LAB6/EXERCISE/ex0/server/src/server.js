import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { createPusher } from "./config/pusher.js";
import { getAdminAuth } from "./config/firebaseAdmin.js";
import { requireFirebaseUser } from "./middleware/auth.js";

const MEDIA_DIR = fileURLToPath(new URL("../uploads", import.meta.url));

/** Connects with async/await (driver 6: no useNewUrlParser/useUnifiedTopology) and listens. */
export async function start({ uri = process.env.MONGODB_URI, port = Number(process.env.PORT) || 4201 } = {}) {
    if (!uri) throw new Error("MONGODB_URI is required");
    await mongoose.connect(uri);
    const app = createApp({
        authenticate: requireFirebaseUser(getAdminAuth),
        broadcaster: createPusher(),
        mediaDir: process.env.MEDIA_DIR || MEDIA_DIR,
        log: (msg) => console.error(msg)
    });
    const server = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
    console.log(`API listening on http://127.0.0.1:${port}`);
    return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    start().catch((err) => {
        console.error(`start failed: ${err.message}`);
        process.exit(1);
    });
}
