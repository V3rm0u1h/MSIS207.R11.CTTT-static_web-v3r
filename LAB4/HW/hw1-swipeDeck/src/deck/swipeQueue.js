/**
 * Immutable FIFO swipe queue. The front card is the one on screen; a swipe
 * dequeues it, and an undo puts the card back at the front (requeueFront).
 * Like the undo stack, every operation returns a new frozen queue.
 */

function assertQueue(queue) {
    if (queue === null || typeof queue !== "object" || !Array.isArray(queue.items)) {
        throw new TypeError("Expected a SwipeQueue created by createSwipeQueue()");
    }
    return queue;
}

function freezeQueue(items) {
    return Object.freeze({ items: Object.freeze(items) });
}

/** Builds a queue; `initial` is listed front → back. */
export function createSwipeQueue(initial = []) {
    if (!Array.isArray(initial)) {
        throw new TypeError("createSwipeQueue expects an array (front → back)");
    }
    return freezeQueue([...initial]);
}

/** The card on screen (undefined when the deck is empty). */
export function front(queue) {
    return assertQueue(queue).items[0];
}

/** Removes the front card. Returns `{ queue, item }`; empty → no-op. */
export function dequeue(queue) {
    assertQueue(queue);
    if (queue.items.length === 0) return { queue, item: undefined };
    return { queue: freezeQueue(queue.items.slice(1)), item: queue.items[0] };
}

/** Puts a card back in front — the inverse of dequeue, used by undo. */
export function requeueFront(queue, item) {
    assertQueue(queue);
    if (item === undefined) {
        throw new TypeError("Cannot requeue undefined");
    }
    return freezeQueue([item, ...queue.items]);
}

export function length(queue) {
    return assertQueue(queue).items.length;
}

/** Read-only view, front → back. */
export function toArray(queue) {
    return assertQueue(queue).items;
}
