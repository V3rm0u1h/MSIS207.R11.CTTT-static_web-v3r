/**
 * Deck state machine. The ONLY stored state is
 *   { queue: SwipeQueue (cards still to swipe), undo: UndoStack (swipes made) }.
 * Score, counts and the "deck finished" flag are all derived from these two.
 *
 * Invariant: every card of the deck is in exactly one of the two structures,
 * so `length(queue) + size(undo) === deck size` after any action sequence.
 */
import { assertCard, assertDeck, assertDirection } from "./cards.js";
import * as Q from "./swipeQueue.js";
import * as S from "./undoStack.js";

/** Builds a fresh deck state (nothing swiped yet). */
export function createDeckState(cards) {
    return Object.freeze({
        queue: Q.createSwipeQueue(assertDeck(cards)),
        undo: S.createUndoStack()
    });
}

/** One undo-stack entry. `seq` is its 1-based position (used by the API). */
function createSwipe(card, direction, seq) {
    return Object.freeze({ seq, card: assertCard(card), direction: assertDirection(direction) });
}

/**
 * Rebuilds the state from a saved history ([{ cardId, direction }], oldest
 * first), as returned by the API. Each entry must name the card that would be
 * at the front at that moment; anything else means the saved history does not
 * belong to this deck, and it is rejected rather than half-applied.
 */
export function hydrateDeckState(cards, history) {
    if (!Array.isArray(history)) {
        throw new TypeError("history must be an array");
    }
    let state = createDeckState(cards);
    for (const entry of history) {
        const next = Q.front(state.queue);
        if (!next || entry === null || typeof entry !== "object" || entry.cardId !== next.id) {
            throw new TypeError("Saved history does not match the deck order");
        }
        state = deckReducer(state, { type: "SWIPE", direction: entry.direction });
    }
    return state;
}

export function deckReducer(state, action) {
    if (action === null || typeof action !== "object" || typeof action.type !== "string") {
        throw new TypeError("deckReducer needs an action object with a string type");
    }
    switch (action.type) {
        case "SWIPE": {
            const direction = assertDirection(action.direction);
            const { queue, item: card } = Q.dequeue(state.queue);
            if (card === undefined) return state; // empty deck: nothing to swipe
            const swipe = createSwipe(card, direction, S.size(state.undo) + 1);
            return Object.freeze({ queue, undo: S.push(state.undo, swipe) });
        }
        case "UNDO": {
            const { stack, item: swipe } = S.pop(state.undo);
            if (swipe === undefined) return state; // nothing to undo
            return Object.freeze({ queue: Q.requeueFront(state.queue, swipe.card), undo: stack });
        }
        case "RESET":
            return createDeckState(action.cards);
        case "HYDRATE":
            return hydrateDeckState(action.cards, action.history);
        default:
            throw new TypeError(`Unknown deck action: ${action.type}`);
    }
}
