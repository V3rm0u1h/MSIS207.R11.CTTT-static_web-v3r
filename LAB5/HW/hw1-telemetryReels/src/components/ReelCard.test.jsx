import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReelCard, { VISIBILITY_THRESHOLD } from "./ReelCard";

const CLIP = {
    _id: "himass-d1-a",
    clip_id: "himass-d1-a",
    title: "Himass POV · Day 1 · slot 1",
    description: "Stand-in demo clip.",
    videoUrl: "https://mdn.github.io/shared-assets/videos/flower.mp4",
    playerTag: "Himass",
    stage: "asia-stars-day-1",
    fps: 60,
    verticalRecoilDeg: 2.4,
    syncOffsetMs: 18,
    isDemo: true,
    endorsements: 3,
    signed: false
};

let observers;
class FakeObserver {
    constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        this.observe = vi.fn();
        this.disconnect = vi.fn();
        observers.push(this);
    }
    fire(isIntersecting) {
        this.callback([{ isIntersecting }]);
    }
}

beforeEach(() => {
    observers = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
});

const renderCard = (clip = CLIP) => render(<ReelCard clip={clip} index={0} total={6} />);

describe("ReelCard viewport engine (slide 24)", () => {
    it("observes the card at a 0.75 threshold and disconnects on unmount", () => {
        const { unmount } = renderCard();
        expect(observers).toHaveLength(1);
        expect(observers[0].options).toEqual({ threshold: VISIBILITY_THRESHOLD });
        expect(VISIBILITY_THRESHOLD).toBe(0.75);
        expect(observers[0].observe).toHaveBeenCalledWith(screen.getByRole("article"));
        unmount();
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it("plays when visible and pauses when it leaves the viewport", async () => {
        const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
        renderCard();
        await act(async () => observers[0].fire(true));
        expect(play).toHaveBeenCalledTimes(1);
        await act(async () => observers[0].fire(false));
        expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    });

    it("traps an autoplay rejection: no unhandled error, video forced muted", async () => {
        const blocked = new DOMException("blocked", "NotAllowedError");
        vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(blocked);
        const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
        const { container } = renderCard();
        const video = container.querySelector("video");
        video.muted = false;
        await act(async () => observers[0].fire(true));
        expect(debug).toHaveBeenCalledWith("Autoplay blocked", blocked);
        expect(video.muted).toBe(true);
    });

    it("exposes the playback toggle with aria-pressed and the contract label", () => {
        renderCard();
        const toggle = screen.getByRole("button", { name: "Toggle reel playback" });
        expect(toggle).toHaveAttribute("aria-pressed", "false");
        expect(toggle).toHaveAccessibleDescription(CLIP.title);
    });
});

describe("Recoil Telemetry HUD", () => {
    it("renders fps, verticalRecoilDeg and syncOffsetMs as a description list", () => {
        renderCard();
        const hud = screen.getByRole("complementary", { name: /Recoil telemetry \(sample values\)/ });
        const terms = within(hud).getAllByRole("term").map((t) => t.textContent);
        const values = within(hud).getAllByRole("definition").map((d) => d.textContent);
        expect(terms).toEqual(["Frame rate", "Vertical recoil", "Sync offset"]);
        expect(values).toEqual(["60 fps stable", "+2.4° per spray", "+18 ms in sync"]);
    });

    it("keeps the marquee decorative and uses the translate3d ticker track", () => {
        const { container } = renderCard();
        const ticker = container.querySelector(".reel-ticker");
        expect(ticker).toHaveAttribute("aria-hidden", "true");
        expect(ticker.querySelectorAll(".ticker-track > span")).toHaveLength(2);
        expect(ticker.textContent).toContain("Sync offset +18 ms");
    });

    it("reels.css: translate3d keyframes and a reduced-motion stop", () => {
        const css = readFileSync("src/styles/reels.css", "utf8");
        expect(css).toMatch(/@keyframes marquee\s*{\s*from\s*{\s*transform:\s*translate3d\(0, 0, 0\);\s*}\s*to\s*{\s*transform:\s*translate3d\(-50%, 0, 0\);/);
        expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.ticker-track\s*{\s*animation:\s*none;\s*transform:\s*none;/);
        expect(css).toMatch(/\.reel-card\s*{[^}]*height:\s*100dvh;[^}]*scroll-snap-align:\s*start;/);
        expect(css).toMatch(/\.reels-container\s*{[^}]*height:\s*100dvh;[^}]*overflow-y:\s*auto;[^}]*scroll-snap-type:\s*y mandatory;/);
        expect(css).toMatch(/\.reel-card video\s*{[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*object-fit:\s*cover;/);
    });
});

describe("Appeal signature button", () => {
    const respond = (status, body) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

    it("signs once: aria-pressed flips only after the server confirms", async () => {
        const fetchMock = respond(200, { ...CLIP, endorsements: 4, signed: true });
        vi.stubGlobal("fetch", fetchMock);
        renderCard();
        const button = screen.getByRole("button", { name: `Sign appeal for ${CLIP.title}` });
        expect(button).toHaveAttribute("aria-pressed", "false");
        await userEvent.click(button);
        expect(await screen.findByRole("button", { name: `Appeal signed for ${CLIP.title}` })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText("4 signatures")).toBeInTheDocument();
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("/api/v2/reels/himass-d1-a/endorse");
        expect(init.method).toBe("PATCH");
        expect(init.headers["X-Voter-Id"]).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("409 DUPLICATE_SIGNATURE is shown as signed with the server count, not as an error", async () => {
        vi.stubGlobal("fetch", respond(409, { error: "Already endorsed", code: "DUPLICATE_SIGNATURE", reel: { ...CLIP, endorsements: 7, signed: true } }));
        renderCard();
        await userEvent.click(screen.getByRole("button", { name: /Sign appeal/ }));
        expect(await screen.findByRole("button", { name: /Appeal signed/ })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText("7 signatures")).toBeInTheDocument();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("a server error keeps the confirmed count and shows an alert", async () => {
        vi.stubGlobal("fetch", respond(500, { error: "Internal Server Error" }));
        renderCard();
        await userEvent.click(screen.getByRole("button", { name: /Sign appeal/ }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Endorsement not recorded");
        expect(screen.getByText("3 signatures")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Sign appeal/ })).toHaveAttribute("aria-pressed", "false");
    });

    it("a double click inside one frame sends a single PATCH", async () => {
        const fetchMock = respond(200, { ...CLIP, endorsements: 4, signed: true });
        vi.stubGlobal("fetch", fetchMock);
        renderCard();
        const button = screen.getByRole("button", { name: /Sign appeal/ });
        await act(async () => {
            button.click();
            button.click();
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe("Project Rules", () => {
    const SOURCES = ["ReelCard.jsx", "TelemetryHud.jsx", "PeopleLayout.jsx", "ReelsFeed.jsx"]
        .map((file) => readFileSync(`src/components/${file}`, "utf8"))
        .join("\n");

    it("Rules 1 & 3: no div, innerHTML or dangerouslySetInnerHTML in the reel components", () => {
        expect(SOURCES).not.toMatch(/<div\b/);
        expect(SOURCES).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });

    it("Rule 1: the rendered card contains no div", () => {
        const { container } = renderCard();
        expect(container.querySelector("div div, article div")).toBeNull();
    });

    it("Rule 2: a clip with bad telemetry or no id throws TypeError", () => {
        const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(() => renderCard({ ...CLIP, fps: "60" })).toThrow(TypeError);
        expect(() => renderCard({ ...CLIP, clip_id: "" })).toThrow(TypeError);
        expect(() => renderCard(null)).toThrow(TypeError);
        quiet.mockRestore();
    });

    it("Rule 3: an XSS payload in the title renders as text", () => {
        const payload = "<img src=x onerror=alert(1)>";
        renderCard({ ...CLIP, title: payload, description: payload });
        expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(payload);
        expect(document.querySelector("img")).toBeNull();
    });

    it("Rule 4: DOM order = video, HUD, ticker, caption, controls", () => {
        const { container } = renderCard();
        const order = [...container.querySelector("article").children].map((el) => el.className.split(" ")[0]);
        expect(order).toEqual(["reel-card__video", "telemetry-hud", "reel-ticker", "reel-card__caption", "reel-controls"]);
    });
});
