import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { deckRouter } from "./routes/deck.routes.js";
import { HttpError } from "./validation.js";

/** Origins allowed to call the API directly (the Vite dev / preview servers). */
export const DEFAULT_ORIGINS = Object.freeze(["http://localhost:5181", "http://127.0.0.1:5181"]);

export function createApp({ origins = DEFAULT_ORIGINS } = {}) {
    if (!Array.isArray(origins) || !origins.every((origin) => typeof origin === "string")) {
        throw new TypeError("origins must be an array of strings");
    }
    const app = express();
    app.disable("x-powered-by");
    app.use(helmet());
    app.use(cors({ origin: [...origins] }));
    app.use(express.json({ limit: "10kb" }));

    app.get("/api/health", (req, res) => {
        res.json({ status: "ok", db: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
    });
    app.use(deckRouter);

    app.use((req, res) => {
        res.status(404).json({ error: "Not found" });
    });

    // Four arguments: Express recognises this as the error handler.
    // eslint-disable-next-line no-unused-vars
    app.use((error, req, res, next) => {
        if (error instanceof HttpError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        // express.json() parse errors (malformed JSON, body too large).
        if (typeof error?.status === "number" && error.status >= 400 && error.status < 500) {
            res.status(error.status).json({ error: error.type === "entity.too.large" ? "Body too large" : "Malformed JSON body" });
            return;
        }
        if (error instanceof mongoose.Error.ValidationError) {
            res.status(400).json({ error: "Invalid document" });
            return;
        }
        console.error(error);
        res.status(500).json({ error: "Internal server error" });
    });
    return app;
}
