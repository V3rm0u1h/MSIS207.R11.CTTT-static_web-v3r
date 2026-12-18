import express from "express";
import helmet from "helmet";
import multer from "multer";
import { postsRouter } from "./routes/posts.js";
import { mediaRouter } from "./routes/media.js";
import { HttpError } from "./lib/validation.js";

/**
 * @param {{ authenticate: import("express").RequestHandler, broadcaster?: any, storage?: any, log?: (msg: string) => void }} deps
 */
export function createApp({ authenticate, broadcaster = null, storage = null, log = () => {} }) {
    const app = express();
    app.disable("x-powered-by");
    app.use(helmet());
    app.use(express.json({ limit: "16kb" }));

    app.get("/api/health", (_req, res) => res.json({ ok: true }));
    app.use("/api/v2/media", mediaRouter({ authenticate, storage }));
    app.use("/api/v2/posts", postsRouter({ authenticate, broadcaster, storage, log }));
    app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

    // Express 5 forwards rejected promises from async handlers here.
    app.use((err, _req, res, _next) => {
        if (err instanceof multer.MulterError) {
            const tooBig = err.code === "LIMIT_FILE_SIZE";
            return res.status(tooBig ? 413 : 400).json({ error: tooBig ? "Image must be 5 MB or smaller" : `Invalid upload (${err.code})` });
        }
        if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
        if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") return res.status(400).json({ error: "Invalid JSON body" });
        if (err?.name === "ValidationError") return res.status(400).json({ error: "Validation failed" });
        log(`unhandled: ${err?.stack ?? err}`);
        return res.status(500).json({ error: "Internal server error" });
    });
    return app;
}
