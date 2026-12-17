import { Router } from "express";
import { Card } from "../models/Card.js";
import { Swipe } from "../models/Swipe.js";
import { HttpError, parseSeqParam, parseSessionId, parseSwipeBody } from "../validation.js";

/**
 * REST API for the deck. Express 5 forwards rejected promises from async
 * handlers to the error middleware, so no try/catch boilerplate is needed.
 *
 *   GET    /api/cards                              deck in order
 *   GET    /api/sessions/:sessionId/swipes         undo stack, bottom → top
 *   POST   /api/sessions/:sessionId/swipes         push { seq, cardId, direction }
 *   DELETE /api/sessions/:sessionId/swipes/:seq    pop — only the top (LIFO)
 *   DELETE /api/sessions/:sessionId                reset the session
 */
export const deckRouter = Router();

const DUPLICATE_KEY = 11000;

/** The current top of a session's stack (null when empty). */
function findTop(sessionId) {
    return Swipe.findOne({ sessionId }).sort({ seq: -1 });
}

deckRouter.get("/api/cards", async (req, res) => {
    const cards = await Card.find().sort({ position: 1 });
    res.json(cards.map((card) => card.toClient()));
});

deckRouter.get("/api/sessions/:sessionId/swipes", async (req, res) => {
    const sessionId = parseSessionId(req.params.sessionId);
    const swipes = await Swipe.find({ sessionId }).sort({ seq: 1 });
    res.json({ sessionId, swipes: swipes.map((swipe) => swipe.toClient()) });
});

deckRouter.post("/api/sessions/:sessionId/swipes", async (req, res) => {
    const sessionId = parseSessionId(req.params.sessionId);
    const { seq, cardId, direction } = parseSwipeBody(req.body);

    // A push must land exactly on top of the stack…
    const top = await findTop(sessionId);
    const expectedSeq = (top?.seq ?? 0) + 1;
    if (seq !== expectedSeq) {
        throw new HttpError(409, `Out of order: expected seq ${expectedSeq}`);
    }
    // …and name the card that is at the front of the queue at that point.
    // Swipes always take the front card and undo puts it back, so the stack
    // is always a prefix of the deck: swipe n is the card at position n − 1.
    const front = await Card.findOne({ position: seq - 1 });
    if (!front) throw new HttpError(409, "The deck has no more cards");
    if (front.cardId !== cardId) {
        throw new HttpError(409, `Card ${cardId} is not at the front of the deck`);
    }

    try {
        const swipe = await Swipe.create({ sessionId, seq, cardId, direction });
        res.status(201).json(swipe.toClient());
    } catch (error) {
        // A concurrent request took this seq (or card) first.
        if (error?.code === DUPLICATE_KEY) throw new HttpError(409, "Conflicting swipe");
        throw error;
    }
});

deckRouter.delete("/api/sessions/:sessionId/swipes/:seq", async (req, res) => {
    const sessionId = parseSessionId(req.params.sessionId);
    const seq = parseSeqParam(req.params.seq);
    const top = await findTop(sessionId);
    if (!top) throw new HttpError(404, "Nothing to undo");
    if (top.seq !== seq) {
        throw new HttpError(409, `Only the top swipe (seq ${top.seq}) can be undone`);
    }
    // Delete by _id AND seq, so a document that changed meanwhile is not hit.
    const result = await Swipe.deleteOne({ _id: top._id, seq });
    if (result.deletedCount !== 1) throw new HttpError(409, "Conflicting undo");
    res.json(top.toClient());
});

deckRouter.delete("/api/sessions/:sessionId", async (req, res) => {
    const sessionId = parseSessionId(req.params.sessionId);
    await Swipe.deleteMany({ sessionId });
    res.status(204).end();
});
