import express from "express";
import helmet from "helmet";
import multer from "multer";
import { postsRouter } from "./routes/posts.js";
import { HttpError } from "./lib/validation.js";

/**
 * @param {{ authenticate: import("express").RequestHandler, broadcaster?: any, mediaDir: string, log?: (msg: string) => void }} deps
 */
export function createApp({ authenticate, broadcaster = null, mediaDir, log = () => {} }) {
    const app = express();
    app.disable("x-powered-by");
    app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
    app.use(express.json({ limit: "16kb" }));

    app.get("/api/health", (_req, res) => res.json({ ok: true }));
    app.use("/api/posts", postsRouter({ authenticate, broadcaster, mediaDir, log }));
    app.use("/media", express.static(mediaDir, { fallthrough: false, index: false, immutable: true, maxAge: "1d" }));
    app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

    // Express 5 forwards rejected promises from async handlers here.
    app.use((err, _req, res, _next) => {
        if (err instanceof multer.MulterError) {
            const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
            return res.status(status).json({ error: status === 413 ? "Image must be 2 MB or smaller" : "Invalid upload" });
        }
        if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
        if (err?.status === 404 || err?.statusCode === 404) return res.status(404).json({ error: "Not found" });
        if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") return res.status(400).json({ error: "Invalid JSON body" });
        if (err?.name === "ValidationError") return res.status(400).json({ error: "Validation failed" });
        log(`unhandled: ${err?.stack ?? err}`);
        return res.status(500).json({ error: "Internal server error" });
    });
    return app;
}
