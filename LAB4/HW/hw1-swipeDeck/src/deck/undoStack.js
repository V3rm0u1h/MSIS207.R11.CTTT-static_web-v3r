/**
 * Dedicated, immutable LIFO stack for the undo history.
 *
 * Every operation returns a NEW frozen stack and never mutates the old one, so
 * a stack can live in React state and each render sees a stable snapshot.
 * Only the top can be read or removed: there is deliberately no way to take an
 * item out of the middle, which is what makes undo strictly last-in first-out.
 */

const EMPTY_ITEMS = Object.freeze([]);

function assertStack(stack) {
    if (stack === null || typeof stack !== "object" || !Array.isArray(stack.items)) {
        throw new TypeError("Expected an UndoStack created by createUndoStack()");
    }
    return stack;
}

function freezeStack(items) {
    return Object.freeze({ items: Object.freeze(items) });
}

/** Builds a stack; `initial` is listed bottom → top. */
export function createUndoStack(initial = EMPTY_ITEMS) {
    if (!Array.isArray(initial)) {
        throw new TypeError("createUndoStack expects an array (bottom → top)");
    }
    return freezeStack([...initial]);
}

/** New stack with `item` on top. */
export function push(stack, item) {
    assertStack(stack);
    if (item === undefined) {
        throw new TypeError("Cannot push undefined onto the undo stack");
    }
    return freezeStack([...stack.items, item]);
}

/**
 * Removes the top item. Returns `{ stack, item }`; popping an empty stack is
 * a no-op that returns the same stack and `item: undefined`.
 */
export function pop(stack) {
    assertStack(stack);
    if (stack.items.length === 0) return { stack, item: undefined };
    return {
        stack: freezeStack(stack.items.slice(0, -1)),
        item: stack.items[stack.items.length - 1]
    };
}

/** The top item without removing it (undefined when empty). */
export function peek(stack) {
    assertStack(stack);
    return stack.items[stack.items.length - 1];
}

export function size(stack) {
    return assertStack(stack).items.length;
}

export function isEmpty(stack) {
    return size(stack) === 0;
}

/** Read-only view, bottom (oldest) → top (newest). */
export function toArray(stack) {
    return assertStack(stack).items;
}
