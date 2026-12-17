import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { appReducer, initialState, selectFiltered, setFilter, setPage } from "./context/appReducer";
import { assertCaseFile } from "./api/caseApi";

const reel = (id, playerTag, stage, extra = {}) => ({
    _id: id, clip_id: id, title: `${playerTag} ${id}`, videoUrl: "https://mdn.github.io/shared-assets/videos/flower.mp4",
    playerTag, stage, fps: 60, verticalRecoilDeg: 2, syncOffsetMs: 10, isDemo: true, endorsements: 0, signed: false, ...extra
});
const REELS = [
    reel("himass-d1-a", "Himass", "asia-stars-day-1"),
    reel("tanvuu-d1-a", "TanVuu", "asia-stars-day-1"),
    reel("himass-d1-b", "Himass", "asia-stars-day-1"),
    reel("tanvuu-d1-b", "TanVuu", "asia-stars-day-1"),
    reel("himass-d2-a", "Himass", "asia-stars-day-2"),
    reel("tanvuu-d2-a", "TanVuu", "asia-stars-day-2", { fps: 30 })
];
const CASE = {
    event: "PUBG Asia Stars 2026", publisher: "KRAFTON", banDate: "2026-09-23",
    players: [{ tag: "Himass", team: "Anyone's Legend" }, { tag: "TanVuu", team: "GAM x TE" }],
    timeline: [
        { id: "day-1", date: "2026-09-17", title: "Day 1", summary: "s", sources: [{ label: "Inven", url: "https://www.invenglobal.com/a" }] },
        { id: "ruling", date: "2026-09-23", title: "Permanent ban", summary: "<img src=x onerror=alert(1)>", sources: [{ label: "Khan", url: "https://sports.khan.co.kr/b" }] }
    ],
    discrepancies: ["Team name differs"],
    telemetryNotice: "Sample values."
};

// Comments are stripped first, so a rule test checks code, not prose.
const code = (path) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{\/\*[\s\S]*?\*\/\}/gm, "");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Routes fetch calls; filtered requests can be held open to test aborts.
let pending;
function installFetch() {
    pending = [];
    const fetchMock = vi.fn((url, init = {}) => {
        const u = new URL(url, "http://localhost");
        if (u.pathname === "/api/v2/case") return Promise.resolve(json(CASE));
        if (u.pathname === "/api/v2/reels" && u.search === "") return Promise.resolve(json(REELS));
        if (u.pathname === "/api/v2/reels") {
            return new Promise((resolve, reject) => {
                const entry = { url: u, resolve, signal: init.signal };
                init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
                pending.push(entry);
            });
        }
        return Promise.resolve(json({ error: "nope" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const openArchive = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Evidence" }));
    return screen.findByText(/Showing 1–4 of 6 clips/);
};
const press = (group, name) => userEvent.click(within(screen.getByRole("group", { name: group })).getByRole("button", { name }));
const titles = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

describe("reducer and selector (pure)", () => {
    it("SET_FILTER resets the page in the same update and rejects unknown values", () => {
        const onPage2 = appReducer(initialState, setPage(2));
        const filtered = appReducer(onPage2, setFilter({ filterTag: "TanVuu" }));
        expect(filtered).toMatchObject({ filterTag: "TanVuu", currentPage: 1 });
        expect(appReducer(filtered, setFilter({ filterTag: "Admin" }))).toBe(filtered);
        expect(appReducer(filtered, setFilter({ filterStage: "finals" }))).toBe(filtered);
        expect(appReducer(filtered, null)).toBe(filtered);
    });

    it("selectFiltered combines player and stage", () => {
        expect(selectFiltered(REELS, "TanVuu", "asia-stars-day-2").map((r) => r._id)).toEqual(["tanvuu-d2-a"]);
        expect(selectFiltered(REELS, null, null)).toHaveLength(6);
    });
});

describe("zero-effect derived filtering", () => {
    it("filters instantly from memory with aria-pressed toggles and stable keys", async () => {
        installFetch();
        render(<App />);
        await openArchive();
        const all = within(screen.getByRole("group", { name: "Player" })).getByRole("button", { name: "All players" });
        expect(all).toHaveAttribute("aria-pressed", "true");

        await press("Player", "TanVuu");
        expect(within(screen.getByRole("group", { name: "Player" })).getByRole("button", { name: "TanVuu" })).toHaveAttribute("aria-pressed", "true");
        expect(all).toHaveAttribute("aria-pressed", "false");
        expect(screen.getByText(/Showing 1–3 of 3 clips \(6 in total\)/)).toBeInTheDocument();
        expect(titles()).toEqual(["TanVuu tanvuu-d1-a", "TanVuu tanvuu-d1-b", "TanVuu tanvuu-d2-a"]);

        await press("Tournament stage", "Day 2");
        expect(titles()).toEqual(["TanVuu tanvuu-d2-a"]);
        await press("Tournament stage", "Day 3");
        expect(screen.getByRole("status")).toHaveTextContent("No evidence clips match these filters.");
    });

    it("a filter change from page 2 lands on page 1 (no effect needed)", async () => {
        installFetch();
        render(<App />);
        await openArchive();
        await userEvent.click(screen.getByRole("button", { name: /page 2/i }));
        expect(screen.getByText(/Showing 5–6 of 6 clips/)).toBeInTheDocument();
        await press("Player", "Himass");
        expect(screen.getByText(/Showing 1–3 of 3 clips/)).toBeInTheDocument();
    });

    it("a newer filter aborts the older refresh; a stale answer never lands", async () => {
        installFetch();
        render(<App />);
        await openArchive();
        await press("Player", "Himass");
        await press("Player", "TanVuu");
        expect(pending).toHaveLength(2);
        expect(pending[0].signal.aborted).toBe(true);
        expect(pending[1].signal.aborted).toBe(false);
        expect(pending[1].url.searchParams.get("player")).toBe("TanVuu");

        // The live request returns fresher counts; they are merged by _id.
        await act(async () => pending[1].resolve(json([{ ...REELS[1], endorsements: 9 }])));
        expect(screen.getAllByText("9").length).toBeGreaterThan(0);
    });

    it("EvidenceGrid source: useMemo filter + slice, no useEffect, keyed by _id", () => {
        const source = code("src/components/EvidenceGrid.jsx");
        expect(source).not.toMatch(/useEffect|useState/);
        expect(source).toMatch(/useMemo\(/);
        expect(source).toMatch(/key=\{item\._id\}/);
        expect(source).not.toMatch(/key=\{(index|i)\}/);
    });
});

describe("case file view (esports case verification)", () => {
    it("renders the sourced timeline with the 23 Sep 2026 ruling as text", async () => {
        installFetch();
        render(<App />);
        await userEvent.click(screen.getByRole("button", { name: "Case file" }));
        expect(await screen.findByRole("heading", { name: /Case file: PUBG Asia Stars 2026/ })).toBeInTheDocument();
        const entries = screen.getAllByRole("listitem").filter((li) => li.classList.contains("case-timeline__entry"));
        expect(entries.map((li) => li.querySelector("time").getAttribute("datetime"))).toEqual(["2026-09-17", "2026-09-23"]);
        expect(entries[1]).toHaveAttribute("data-ban", "true");
        expect(screen.getByRole("link", { name: /Khan/ })).toHaveAttribute("href", "https://sports.khan.co.kr/b");
        expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
        expect(document.querySelector("img")).toBeNull();
    });

    it("Rule 2: an unsourced or non-https entry is rejected", () => {
        expect(() => assertCaseFile({ ...CASE, timeline: [{ ...CASE.timeline[0], sources: [] }] })).toThrow(TypeError);
        expect(() => assertCaseFile({ ...CASE, timeline: [{ ...CASE.timeline[0], sources: [{ label: "x", url: "javascript:alert(1)" }] }] })).toThrow(TypeError);
        expect(() => assertCaseFile(null)).toThrow(TypeError);
    });
});

describe("Project Rules (whole app)", () => {
    it("Rules 1 & 3: no div / innerHTML anywhere in src components", () => {
        const files = ["App.jsx", "components/EvidenceGrid.jsx", "components/EvidenceCard.jsx", "components/FilterBar.jsx", "components/CaseTimeline.jsx", "components/ViewTabs.jsx", "components/Pagination.jsx"];
        const source = files.map((f) => code(`src/${f}`)).join("\n");
        expect(source).not.toMatch(/<div\b/);
        expect(source).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });

    it("Rule 1: the rendered app contains no div below #root", async () => {
        installFetch();
        const { container } = render(<App />);
        await openArchive();
        expect(container.querySelector("div")).toBeNull();
    });

    it("Rule 2: FilterBar without a handler throws TypeError", async () => {
        const { default: FilterBar } = await import("./components/FilterBar");
        const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(() => render(<FilterBar filterTag={null} filterStage={null} />)).toThrow(TypeError);
        quiet.mockRestore();
    });

    it("Rule 4: archive cards follow data order", async () => {
        installFetch();
        render(<App />);
        await openArchive();
        expect(titles()).toEqual(REELS.slice(0, 4).map((r) => r.title));
    });
});
