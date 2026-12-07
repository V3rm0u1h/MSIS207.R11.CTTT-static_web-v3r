import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { StrictMode } from "react";
import { renderHook } from "@testing-library/react";
import { useEvidenceMcp } from "./useEvidenceMcp";
import { queryClips, MAX_RESULTS } from "../mcp/queryClips";

function installModelContext() {
    const tools = new Map();
    const mc = {
        registerTool: vi.fn((tool) => tools.set(tool.name, tool)),
        unregisterTool: vi.fn((name) => tools.delete(name)),
        tools
    };
    Object.defineProperty(navigator, "modelContext", { value: mc, configurable: true, writable: true });
    return mc;
}
const removeModelContext = () => { delete navigator.modelContext; };

const REELS = [
    { clip_id: "demo-1", title: "Demo clip (CC0) · Flower", description: "Not evidence.", source: "MDN Web Docs sample media, CC0", media_url: "https://mdn.github.io/shared-assets/videos/flower.mp4", endorsements: 4 },
    { clip_id: "demo-2", title: "Demo clip (CC0) · Friday", description: "Not evidence.", source: "MDN Web Docs sample media, CC0", media_url: "javascript:alert(1)", endorsements: 0 }
];
let fetchMock;
const parse = (result) => JSON.parse(result.content[0].text);

beforeEach(() => {
    fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => REELS }));
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { removeModelContext(); vi.unstubAllGlobals(); });

describe("useEvidenceMcp", () => {
    test("registers searchEvidenceClips with the exact contract and readOnlyHint: true", () => {
        const mc = installModelContext();
        renderHook(() => useEvidenceMcp());
        expect(mc.registerTool).toHaveBeenCalledTimes(1);
        const tool = mc.registerTool.mock.calls[0][0];
        expect(tool).toMatchObject({
            name: "searchEvidenceClips",
            description: "Query FPS telemetry and handcam clips by player",
            parameters: { type: "object", properties: { player: { type: "string" } } },
            readOnlyHint: true
        });
        expect(typeof tool.execute).toBe("function");
    });

    test("unregisters on unmount; StrictMode leaves exactly one registration", () => {
        const mc = installModelContext();
        const { unmount } = renderHook(() => useEvidenceMcp(), { wrapper: StrictMode });
        expect(mc.tools.has("searchEvidenceClips")).toBe(true);
        expect(mc.registerTool.mock.calls.length - mc.unregisterTool.mock.calls.length).toBe(1);
        unmount();
        expect(mc.unregisterTool).toHaveBeenLastCalledWith("searchEvidenceClips");
        expect(mc.tools.size).toBe(0);
    });

    test("without navigator.modelContext nothing is registered and nothing throws", () => {
        removeModelContext();
        expect("modelContext" in navigator).toBe(false);
        const { unmount } = renderHook(() => useEvidenceMcp());
        expect(() => unmount()).not.toThrow();
    });

    test("execute({ player }) returns matching clips and performs GET requests only", async () => {
        const mc = installModelContext();
        renderHook(() => useEvidenceMcp());
        const result = await mc.tools.get("searchEvidenceClips").execute({ player: "flower" });
        const data = parse(result);
        expect(result.isError).toBeUndefined();
        expect(data.player).toBe("flower");
        expect(data.count).toBe(1);
        expect(data.clips).toEqual([{ clip_id: "demo-1", title: "Demo clip (CC0) · Flower", source: "MDN Web Docs sample media, CC0", endorsements: 4, media_url: "https://mdn.github.io/shared-assets/videos/flower.mp4" }]);
        expect(data.notice).toMatch(/untrusted/);
        for (const [, opts = {}] of fetchMock.mock.calls) expect(opts.method ?? "GET").toBe("GET");
    });
});

describe("queryClips", () => {
    test("is case-insensitive across title/description/source and strips unsafe URLs", async () => {
        const data = parse(await queryClips("  MDN  "));
        expect(data.count).toBe(2);
        expect(data.clips.find((c) => c.clip_id === "demo-2").media_url).toBeNull();
    });

    test("invalid input returns isError content without calling the API", async () => {
        for (const bad of [undefined, "", "   ", 42, "x".repeat(81)]) {
            const result = await queryClips(bad);
            expect(result.isError).toBe(true);
        }
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test("API failure becomes an isError result (never a raw throw)", async () => {
        fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const result = await queryClips("flower");
        expect(result.isError).toBe(true);
        expect(parse(result).error).toMatch(/unavailable/);
    });

    test("caps results at MAX_RESULTS", async () => {
        const many = Array.from({ length: 30 }, (_, i) => ({ clip_id: `c${i}`, title: `player one ${i}`, endorsements: 0 }));
        fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => many });
        const data = parse(await queryClips("player one"));
        expect(data.count).toBe(30);
        expect(data.clips).toHaveLength(MAX_RESULTS);
        expect(data.truncated).toBe(true);
    });
});
