import { describe, expect, it } from "vitest";
import { assertTelemetry, describeTelemetry, tickerText } from "./telemetry";

const SAMPLE = { fps: 60, verticalRecoilDeg: 2.4, syncOffsetMs: 18 };

describe("telemetry helpers", () => {
    it("formats each metric with a text status", () => {
        expect(describeTelemetry(SAMPLE)).toEqual([
            expect.objectContaining({ key: "fps", value: "60 fps", status: "ok", statusText: "stable" }),
            expect.objectContaining({ key: "verticalRecoilDeg", value: "+2.4°" }),
            expect.objectContaining({ key: "syncOffsetMs", value: "+18 ms", status: "ok", statusText: "in sync" })
        ]);
    });

    it("flags low frame rates and desync, and signs negative values", () => {
        const [fps, recoil, sync] = describeTelemetry({ fps: 29.97, verticalRecoilDeg: -1.25, syncOffsetMs: -64 });
        expect(fps).toMatchObject({ value: "29.97 fps", status: "warn" });
        expect(recoil.value).toBe("−1.3°");
        expect(sync).toMatchObject({ value: "−64 ms", status: "warn", statusText: "desync" });
        expect(describeTelemetry({ ...SAMPLE, syncOffsetMs: 0 })[2].value).toBe("±0 ms");
    });

    it("Rule 2: rejects missing, NaN, string or non-positive values", () => {
        for (const bad of [null, {}, { ...SAMPLE, fps: Number.NaN }, { ...SAMPLE, verticalRecoilDeg: "2" }, { ...SAMPLE, fps: 0 }, { ...SAMPLE, syncOffsetMs: Infinity }]) {
            expect(() => assertTelemetry(bad)).toThrow(TypeError);
        }
    });

    it("builds one ticker line", () => {
        expect(tickerText(SAMPLE)).toBe("Frame rate 60 fps · Vertical recoil +2.4° · Sync offset +18 ms");
    });
});
