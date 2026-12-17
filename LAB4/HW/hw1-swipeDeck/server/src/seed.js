import { DEFAULT_CARDS } from "../../src/deck/cards.js";
import { Card } from "./models/Card.js";

/**
 * Loads the bundled deck (the same validated DEFAULT_CARDS the client uses
 * offline) into MongoDB. Idempotent: upserts by cardId, keeps the order.
 */
export async function seedCards(cards = DEFAULT_CARDS) {
    await Card.bulkWrite(
        cards.map((card, position) => ({
            updateOne: {
                filter: { cardId: card.id },
                update: { $set: { position, name: card.name, tagline: card.tagline, myTries: card.myTries, rivalTries: card.rivalTries } },
                upsert: true
            }
        }))
    );
    return Card.countDocuments();
}
