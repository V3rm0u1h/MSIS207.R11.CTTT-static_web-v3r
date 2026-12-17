/**
 * Pure input classifiers shared by the keyboard and pointer listeners.
 * Kept free of React so every rule can be unit-tested directly.
 */

/** Horizontal distance (CSS px) a drag must cover to count as a swipe. */
export const SWIPE_THRESHOLD_PX = 96;

/** Commands the deck understands. */
export const COMMANDS = Object.freeze(["LEFT", "RIGHT", "UNDO"]);

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** True when the key press belongs to a text field, not to the deck. */
function isEditableTarget(target) {
    if (target === null || typeof target !== "object") return false;
    if (EDITABLE_TAGS.has(target.tagName)) return true;
    return target.isContentEditable === true;
}

/**
 * Maps a keydown event to a deck command, or null when the deck must ignore
 * it (input isolation):
 *  - already handled (defaultPrevented), IME composition, or auto-repeat
 *    (holding an arrow must not drain the whole deck);
 *  - typed into an input / textarea / select / contenteditable;
 *  - Alt or Meta held (browser and OS shortcuts such as Alt+← "Back").
 * ArrowLeft / ArrowRight swipe; Ctrl+Z or a plain "U" undoes.
 */
export function commandForKey(event) {
    if (event === null || typeof event !== "object" || typeof event.key !== "string") {
        return null;
    }
    if (event.defaultPrevented || event.isComposing || event.repeat) return null;
    if (isEditableTarget(event.target)) return null;
    if (event.altKey || event.metaKey) return null;

    const key = event.key;
    if (event.ctrlKey) {
        return key === "z" || key === "Z" ? "UNDO" : null;
    }
    if (key === "ArrowLeft") return "LEFT";
    if (key === "ArrowRight") return "RIGHT";
    if (key === "u" || key === "U") return "UNDO";
    return null;
}

/**
 * Decides what a finished drag means: "LEFT", "RIGHT" or null (snap back).
 * Non-finite input (NaN from a broken event) never swipes.
 */
export function directionForDrag(deltaX, threshold = SWIPE_THRESHOLD_PX) {
    if (typeof deltaX !== "number" || !Number.isFinite(deltaX)) return null;
    if (deltaX <= -threshold) return "LEFT";
    if (deltaX >= threshold) return "RIGHT";
    return null;
}
