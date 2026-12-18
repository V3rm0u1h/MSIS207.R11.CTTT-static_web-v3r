import { describe, expect, it } from "vitest";
import { sniffImageType } from "../src/lib/magicBytes.js";
import { GIF_HEAD, HTML_AS_PNG, JPEG_HEAD, PNG_1PX, WEBP_HEAD } from "./fixtures.js";

describe("sniffImageType (magic bytes, not the declared MIME)", () => {
    it("recognises JPEG, PNG and WebP signatures", async () => {
        expect(await sniffImageType(JPEG_HEAD)).toBe("image/jpeg");
        expect(await sniffImageType(PNG_1PX)).toBe("image/png");
        expect(await sniffImageType(WEBP_HEAD)).toBe("image/webp");
    });

    it("rejects HTML/script disguised as an image, other image types and empty input", async () => {
        expect(await sniffImageType(HTML_AS_PNG)).toBeNull();
        expect(await sniffImageType(GIF_HEAD)).toBeNull();
        expect(await sniffImageType(Buffer.alloc(0))).toBeNull();
        expect(await sniffImageType("not bytes")).toBeNull();
    });
});
