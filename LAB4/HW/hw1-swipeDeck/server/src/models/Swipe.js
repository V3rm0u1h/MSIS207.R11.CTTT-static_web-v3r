import mongoose from "mongoose";
import { DIRECTIONS } from "../../../src/deck/cards.js";

/**
 * One entry of a session's undo stack. `seq` is the 1-based stack position:
 * the swipe with the highest seq is the top, and only the top may be deleted
 * (LIFO). The unique (sessionId, seq) index makes two concurrent POSTs for the
 * same position impossible; (sessionId, cardId) stops a card being swiped twice.
 */
const swipeSchema = new mongoose.Schema(
    {
        sessionId: { type: String, required: true },
        seq: { type: Number, required: true, min: 1, validate: Number.isInteger },
        cardId: { type: String, required: true },
        direction: { type: String, required: true, enum: DIRECTIONS }
    },
    { strict: "throw", versionKey: false, timestamps: { createdAt: true, updatedAt: false } }
);

swipeSchema.index({ sessionId: 1, seq: 1 }, { unique: true });
swipeSchema.index({ sessionId: 1, cardId: 1 }, { unique: true });

swipeSchema.methods.toClient = function toClient() {
    return { seq: this.seq, cardId: this.cardId, direction: this.direction };
};

export const Swipe = mongoose.models.Swipe ?? mongoose.model("Swipe", swipeSchema);
