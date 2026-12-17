const crypto = require("node:crypto");
const express = require("express");
const cors = require("cors");
const { createStore } = require("./db");
const { HttpError, parseForum, parseMessageBody } = require("./validation");

/**
 * Sprint 3 contract (slide 27): Express + CORS, GET /api/messages/:forum and
 * POST /api/messages/:forum with payload validation and crypto.randomUUID().
 * Plus GET /api/time, which the client uses to measure its clock delta for
 * the zero-drift SLA countdown.
 */
function createApp({ db = createStore(), origin = "http://localhost:5173", now = () => new Date() } = {}) {
    const app = express();
    app.disable("x-powered-by");
    app.use(cors({ origin }));
    app.use(express.json({ limit: "16kb" }));

    app.get("/api/time", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ now: now().getTime() });
    });

    app.get("/api/messages/:forum", async (req, res) => {
        const messages = await db.getMessagesByForum(parseForum(req.params.forum));
        res.json(messages);
    });

    app.post("/api/messages/:forum", async (req, res) => {
        const forum = parseForum(req.params.forum);
        const { text, author } = parseMessageBody(req.body);
        // Server-owned fields come LAST and the body is whitelisted: the
        // slide's `{ id, ...req.body, timestamp }` would let a client
        // overwrite `id` or add arbitrary fields.
        const newMessage = { text, author, id: crypto.randomUUID(), timestamp: now().toISOString() };
        await db.addMessage(forum, newMessage);
        res.status(201).json(newMessage);
    });

    app.use((req, res) => res.status(404).json({ error: "Not found" }));

    // eslint-disable-next-line no-unused-vars
    app.use((error, req, res, next) => {
        if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
        if (error?.type === "entity.parse.failed") return res.status(400).json({ error: "Malformed JSON body" });
        if (error?.type === "entity.too.large") return res.status(413).json({ error: "Body too large" });
        console.error(error);
        return res.status(500).json({ error: "Internal server error" });
    });
    return app;
}

module.exports = { createApp };
