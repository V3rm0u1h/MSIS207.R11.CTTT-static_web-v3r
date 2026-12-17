import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import CaseWorkspace, { appealMessage } from "../components/CaseWorkspace.jsx";
import { dossiers, findDossier } from "../data/dossiers.js";
import { measureOffset, ServerClockProvider, useServerClock } from "./ServerClock.jsx";
import { useForumMessages } from "./useForumMessages.js";

const msg = (id, text = `message ${id}`) => ({ id, author: "Clerk", text, timestamp: "2026-12-18T00:00:00.000Z" });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** fetch stub: per-URL+method handlers; records every call. */
function stubFetch(handler) {
    const fn = vi.fn(async (url, init = {}) => handler(String(url), init));
    vi.stubGlobal("fetch", fn);
    return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("useForumMessages (slide 26 contract)", () => {
    it("loads the forum, then loading turns false", async () => {
        stubFetch(() => json([msg("a")]));
        const { result } = renderHook(() => useForumMessages("himass"));
        expect(result.current.loading).toBe(true);
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.data.map((m) => m.id)).toEqual(["a"]);
        expect(fetch).toHaveBeenCalledWith("/api/messages/himass", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    });

    it("aborts the request on unmount", async () => {
        let seen;
        stubFetch((url, init) => {
            seen = init.signal;
            return new Promise(() => {}); // never answers
        });
        const { unmount } = renderHook(() => useForumMessages("himass"));
        expect(seen.aborted).toBe(false);
        unmount();
        expect(seen.aborted).toBe(true);
    });

    it("a late answer for the previous forum never overwrites the current one", async () => {
        const pending = {};
        stubFetch((url) => new Promise((resolve) => { pending[url] = resolve; }));
        const { result, rerender } = renderHook(({ id }) => useForumMessages(id), { initialProps: { id: "himass" } });
        rerender({ id: "tanvuu" });
        await act(async () => pending["/api/messages/tanvuu"](json([msg("t1")])));
        await act(async () => pending["/api/messages/himass"](json([msg("h1")]))); // stale, arrives last
        expect(result.current.data.map((m) => m.id)).toEqual(["t1"]);
        expect(result.current.loading).toBe(false);
        expect(result.current.error).toBeNull();
    });

    it("a stale answer arriving FIRST does not end the current forum's loading state", async () => {
        const pending = {};
        stubFetch((url) => new Promise((resolve) => { pending[url] = resolve; }));
        const { result, rerender } = renderHook(({ id }) => useForumMessages(id), { initialProps: { id: "himass" } });
        rerender({ id: "tanvuu" });
        await act(async () => pending["/api/messages/himass"](json([msg("h1")]))); // stale, arrives first
        // tanvuu is still in flight: still loading, and no foreign data shown.
        expect(result.current.loading).toBe(true);
        expect(result.current.data).toEqual([]);
        await act(async () => pending["/api/messages/tanvuu"](json([msg("t1")])));
        expect(result.current.loading).toBe(false);
        expect(result.current.data.map((m) => m.id)).toEqual(["t1"]);
    });

    it("reports HTTP errors and malformed bodies as `error`", async () => {
        stubFetch(() => json({ error: "Invalid forum id" }, 400));
        const { result } = renderHook(() => useForumMessages("himass"));
        await waitFor(() => expect(result.current.error).toBe("Invalid forum id"));
        stubFetch(() => json([{ id: 1 }]));
        act(() => result.current.refetch());
        await waitFor(() => expect(result.current.error).toBe("Malformed message"));
    });

    it("postMessage sends only author + text, then refetches", async () => {
        const calls = stubFetch((url, init) => (init.method === "POST" ? json(msg("new"), 201) : json([msg("a")])));
        const { result } = renderHook(() => useForumMessages("himass"));
        await waitFor(() => expect(result.current.loading).toBe(false));
        await act(() => result.current.postMessage({ author: "A", text: "T", id: "forged" }));
        const post = calls.mock.calls.find(([, init]) => init.method === "POST");
        expect(JSON.parse(post[1].body)).toEqual({ author: "A", text: "T" });
        await waitFor(() => expect(calls.mock.calls.filter(([, init]) => !init.method)).toHaveLength(2));
    });

    it("rejects an invalid forum id before any request (Rule 2)", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        stubFetch(() => json([]));
        expect(() => renderHook(() => useForumMessages("../admin"))).toThrow(TypeError);
        expect(fetch).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe("server clock delta", () => {
    it("uses the round-trip midpoint", () => {
        expect(measureOffset(10_500, 1000, 2000)).toBe(9000);
        expect(() => measureOffset(1, 2000, 1000)).toThrow(TypeError);
        expect(() => measureOffset("1", 0, 0)).toThrow(TypeError);
    });

    it("the provider measures GET /api/time and falls back to the device clock", async () => {
        const serverNow = Date.now() + 90_000;
        stubFetch(() => json({ now: serverNow }));
        const { result } = renderHook(() => useServerClock(), { wrapper: ServerClockProvider });
        await waitFor(() => expect(result.current.status).toBe("server"));
        expect(Math.abs(result.current.offsetMs - 90_000)).toBeLessThan(1000);

        stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
        const { result: down } = renderHook(() => useServerClock(), { wrapper: ServerClockProvider });
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(down.current).toEqual({ offsetMs: 0, status: "device" });
    });
});

describe("CaseWorkspace (full-stack flow, fetch stubbed)", () => {
    const HIMASS = findDossier(dossiers, "himass");
    const VALID = { appellant: "Himass", email: "h@example.com", matchId: "PVS-R3-M07", statement: "Firmware bug explains the recoil; replay attached here." };

    async function fillAndSubmit(user) {
        await user.type(screen.getByLabelText(/Your name or handle/), VALID.appellant);
        await user.type(screen.getByLabelText(/Contact email/), VALID.email);
        await user.type(screen.getByLabelText(/Match ID/), VALID.matchId);
        await user.type(screen.getByLabelText(/Appeal statement/), VALID.statement);
        await user.click(screen.getByRole("button", { name: "Submit appeal" }));
    }

    it("a filed appeal is POSTed to the case forum and appears in the discussion", async () => {
        const store = [msg("seed")];
        stubFetch((url, init) => {
            if (init.method === "POST") {
                const created = { ...JSON.parse(init.body), id: "srv-1", timestamp: "2026-12-18T01:00:00.000Z" };
                store.push(created);
                return json(created, 201);
            }
            return json(store);
        });
        const user = userEvent.setup();
        render(<CaseWorkspace player={HIMASS} />);
        await fillAndSubmit(user);
        const discussion = screen.getByRole("region", { name: "Case discussion" });
        expect(await within(discussion).findByText(/^\[APPEAL PVS-R3-M07\] Firmware bug/)).toBeInTheDocument();
        expect(screen.getByRole("region", { name: "Submitted appeal" })).toBeInTheDocument();
    });

    it("a failed POST keeps the values, shows an alert and records no submission", async () => {
        stubFetch((url, init) => (init.method === "POST" ? json({ error: "Missing required fields" }, 400) : json([])));
        const user = userEvent.setup();
        render(<CaseWorkspace player={HIMASS} />);
        await fillAndSubmit(user);
        expect(await screen.findByText("Could not submit: Missing required fields")).toHaveAttribute("role", "alert");
        expect(screen.queryByRole("region", { name: "Submitted appeal" })).toBeNull();
        expect(screen.getByLabelText(/Your name or handle/)).toHaveValue("Himass");
    });

    it("the comment form posts and then clears itself", async () => {
        stubFetch((url, init) => (init.method === "POST" ? json(msg("c1", "Hello"), 201) : json([])));
        const user = userEvent.setup();
        render(<CaseWorkspace player={HIMASS} />);
        const form = screen.getByRole("form", { name: "Add a comment" });
        await user.type(within(form).getByLabelText(/Name/), "Fan");
        await user.type(within(form).getByLabelText(/Comment/), "Hello");
        await user.click(within(form).getByRole("button", { name: "Post comment" }));
        await waitFor(() => expect(within(form).getByLabelText(/Comment/)).toHaveValue(""));
    });

    it("an unreachable API shows a retryable alert, and the appeal form still renders", async () => {
        stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
        render(<CaseWorkspace player={HIMASS} />);
        expect(await screen.findByText(/Discussion unavailable \(Failed to fetch\)/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Submit appeal" })).toBeInTheDocument();
    });

    it("appealMessage adds the evidence link only when given", () => {
        expect(appealMessage({ ...VALID, evidenceUrl: "" }).text).not.toContain("Evidence");
        expect(appealMessage({ ...VALID, evidenceUrl: "https://x.example/r" }).text).toMatch(/\nEvidence: https:\/\/x\.example\/r$/);
    });

    it("an XSS payload in a forum message is rendered as text (Rule 3)", async () => {
        stubFetch(() => json([msg("x", "<img src=x onerror=alert(1)>")]));
        render(<CaseWorkspace player={HIMASS} />);
        expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
        expect(document.querySelector("img")).toBeNull();
    });
});
