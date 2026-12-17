import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const INDEX_HTML = readFileSync("index.html", "utf8");
const STYLES = readFileSync("src/components/SwipeDeck.css", "utf8");

// WCAG 2.2 AA contrast (1.4.3 text, 1.4.11 non-text) from the real --deck-* tokens.
function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map((pair) => {
        const channel = parseInt(pair, 16) / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
}
const T = Object.fromEntries(
    [...INDEX_HTML.matchAll(/--deck-([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([, name, value]) => [name, value.toLowerCase()])
);

describe("design tokens", () => {
    test("the contrast maths matches the WCAG reference values", () => {
        expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    });

    test("the stylesheet uses tokens, not hard-coded colours", () => {
        expect(STYLES.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    });

    test.each([
        ["text", "background"], ["text", "surface"], ["text", "card"], ["muted", "surface"],
        ["muted", "card"], ["accent", "surface"], ["accent", "background"], ["danger", "card"],
        ["ok", "card"], ["text", "button"], ["text", "button-hover"], ["muted", "surface"]
    ])("1.4.3: %s on %s is at least 4.5:1", (fg, bg) => {
        expect(contrast(T[fg], T[bg])).toBeGreaterThanOrEqual(4.5);
    });

    test.each([
        ["border", "surface"], ["border", "background"], ["focus", "surface"],
        ["focus", "background"], ["accent", "button"], ["danger", "card"], ["ok", "card"]
    ])("1.4.11: %s on %s is at least 3:1", (fg, bg) => {
        expect(contrast(T[fg], T[bg])).toBeGreaterThanOrEqual(3);
    });
});
