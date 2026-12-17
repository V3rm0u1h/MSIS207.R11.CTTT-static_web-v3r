import { pathToFileURL } from "node:url";
import { createApp } from "./app.js";
import { connectDB, disconnectDB } from "./db.js";

export async function start({ uri = process.env.MONGODB_URI, port = Number(process.env.PORT) || 4181 } = {}) {
    await connectDB(uri);
    const app = createApp();
    // Resolve only once the port is bound; EADDRINUSE rejects.
    const server = await new Promise((resolve, reject) => {
        const listening = app.listen(port);
        listening.once("listening", () => resolve(listening));
        listening.once("error", reject);
    });
    console.log(`Swipe deck API on http://localhost:${port}`);

    const shutdown = async () => {
        server.close();
        await disconnectDB();
        process.exit(0);
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
    return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    start().catch((error) => {
        console.error("Failed to start API:", error.message);
        process.exit(1);
    });
}
