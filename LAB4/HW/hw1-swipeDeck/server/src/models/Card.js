import mongoose from "mongoose";

/** One deck card. `position` fixes the deck order (0 = first card). */
const cardSchema = new mongoose.Schema(
    {
        cardId: { type: String, required: true, unique: true, match: /^[a-z0-9-]{1,40}$/ },
        position: { type: Number, required: true, unique: true, min: 0 },
        name: { type: String, required: true, trim: true, maxlength: 60 },
        tagline: { type: String, required: true, trim: true, maxlength: 160 },
        myTries: { type: Number, required: true, min: 0, max: 10_000, validate: Number.isInteger },
        rivalTries: { type: Number, required: true, min: 0, max: 10_000, validate: Number.isInteger }
    },
    { strict: "throw", versionKey: false }
);

/** Shape the client expects (same fields as src/deck/cards.js). */
cardSchema.methods.toClient = function toClient() {
    return { id: this.cardId, name: this.name, tagline: this.tagline, myTries: this.myTries, rivalTries: this.rivalTries };
};

export const Card = mongoose.models.Card ?? mongoose.model("Card", cardSchema);
