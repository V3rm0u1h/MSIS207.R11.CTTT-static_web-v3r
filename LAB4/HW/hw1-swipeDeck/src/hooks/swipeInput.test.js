import { describe, expect, it } from "vitest";
import { commandForKey, directionForDrag, SWIPE_THRESHOLD_PX } from "./swipeInput.js";

const key = (k, extra = {}) => ({ key: k, target: { tagName: "BODY" }, ...extra });

describe("commandForKey", () => {
    it.each([
        ["ArrowLeft", {}, "LEFT"],
        ["ArrowRight", {}, "RIGHT"],
        ["u", {}, "UNDO"],
        ["U", {}, "UNDO"],
        ["z", { ctrlKey: true }, "UNDO"],
        ["Z", { ctrlKey: true }, "UNDO"],
        ["z", {}, null],
        ["ArrowUp", {}, null],
        ["Enter", {}, null]
    ])("%s %o → %s", (k, extra, expected) => {
        expect(commandForKey(key(k, extra))).toBe(expected);
    });

    it.each(["INPUT", "TEXTAREA", "SELECT"])("ignores keys typed into a %s", (tagName) => {
        expect(commandForKey(key("ArrowLeft", { target: { tagName } }))).toBeNull();
    });

    it("ignores contenteditable, repeats, IME composition and handled events", () => {
        expect(commandForKey(key("ArrowLeft", { target: { tagName: "P", isContentEditable: true } }))).toBeNull();
        expect(commandForKey(key("ArrowLeft", { repeat: true }))).toBeNull();
        expect(commandForKey(key("ArrowLeft", { isComposing: true }))).toBeNull();
        expect(commandForKey(key("ArrowLeft", { defaultPrevented: true }))).toBeNull();
    });

    it("leaves browser shortcuts alone (Alt+← is Back, Ctrl+→ moves by word)", () => {
        expect(commandForKey(key("ArrowLeft", { altKey: true }))).toBeNull();
        expect(commandForKey(key("ArrowRight", { metaKey: true }))).toBeNull();
        expect(commandForKey(key("ArrowRight", { ctrlKey: true }))).toBeNull();
    });

    it("returns null for malformed events (Rule 2)", () => {
        expect(commandForKey(null)).toBeNull();
        expect(commandForKey({})).toBeNull();
    });
});

describe("directionForDrag", () => {
    it("needs the full threshold in either direction", () => {
        expect(directionForDrag(-SWIPE_THRESHOLD_PX)).toBe("LEFT");
        expect(directionForDrag(SWIPE_THRESHOLD_PX)).toBe("RIGHT");
        expect(directionForDrag(SWIPE_THRESHOLD_PX - 1)).toBeNull();
        expect(directionForDrag(0)).toBeNull();
    });

    it("never swipes on non-finite input", () => {
        expect(directionForDrag(Number.NaN)).toBeNull();
        expect(directionForDrag(Infinity)).toBeNull();
        expect(directionForDrag("200")).toBeNull();
    });
});
