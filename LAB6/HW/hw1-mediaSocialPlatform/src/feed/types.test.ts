import { describe, expect, it } from "vitest";
import { isTrustedMediaUrl } from "./types";

describe("isTrustedMediaUrl", () => {
    const base = "https://cdn.example/evidence";
    it("accepts objects under the configured base", () => {
        expect(isTrustedMediaUrl("https://cdn.example/evidence/uploads/ana/x.png", base)).toBe(true);
        expect(isTrustedMediaUrl("https://cdn.example/evidence/uploads/ana/x.png", base + "/")).toBe(true);
    });
    it("rejects other hosts, look-alike prefixes and traversal", () => {
        expect(isTrustedMediaUrl("https://evil.example/evidence/x.png", base)).toBe(false);
        expect(isTrustedMediaUrl("https://cdn.example/evidence-evil/x.png", base)).toBe(false);
        expect(isTrustedMediaUrl("https://cdn.example.evil.com/evidence/x.png", base)).toBe(false);
        expect(isTrustedMediaUrl("https://cdn.example/evidence/../private/x.png", base)).toBe(false);
    });
    it("accepts nothing when the base is not configured", () => {
        expect(isTrustedMediaUrl("https://cdn.example/evidence/x.png", null)).toBe(false);
        expect(isTrustedMediaUrl("https://cdn.example/evidence/x.png", "")).toBe(false);
    });
});
