import { StrictMode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { DEFAULT_CARDS } from "./deck/cards.js";

const SESSION = "11111111-2222-4333-8444-555555555555";
const CARDS = DEFAULT_CARDS.slice(0, 3);

/** In-memory stand-in for src/api/deckApi.js. */
function fakeApi({ history = [], cards = CARDS, fail = {} } = {}) {
    const log = [];
    return {
        log,
        loadOrCreateSessionId: vi.fn(() => SESSION),
        replaceSessionId: vi.fn(() => "99999999-2222-4333-8444-555555555555"),
        fetchCards: vi.fn(async () => {
            if (fail.load) throw new Error("connect ECONNREFUSED");
            return cards;
        }),
        fetchSwipes: vi.fn(async () => history),
        postSwipe: vi.fn(async (sessionId, swipe) => {
            log.push(["POST", sessionId, swipe.seq, swipe.card.id, swipe.direction]);
            if (fail.post) throw new Error("Out of order: expected seq 1");
            return {};
        }),
        deleteSwipe: vi.fn(async (sessionId, seq) => {
            log.push(["DELETE", sessionId, seq]);
            return {};
        }),
        deleteSession: vi.fn(async (sessionId) => {
            log.push(["RESET", sessionId]);
            return null;
        })
    };
}

const cardTitle = () => screen.getByRole("region", { name: "Current card" }).querySelector("h3")?.textContent;

describe("App persistence", () => {
    it("restores the saved undo stack from the server", async () => {
        const api = fakeApi({ history: [{ seq: 1, cardId: CARDS[0].id, direction: "LEFT" }] });
        render(<App api={api} />);
        await screen.findByText("Đã lưu vào MongoDB.");
        expect(cardTitle()).toBe(CARDS[1].name);
        expect(document.querySelector('[data-metric="swiped"]')).toHaveTextContent("1");
    });

    it("mirrors swipes and undos to the API in stack order", async () => {
        const api = fakeApi();
        const user = userEvent.setup();
        render(<App api={api} />);
        await screen.findByText("Đã lưu vào MongoDB.");
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        await user.click(screen.getByRole("button", { name: /Dừng lại/ }));
        await user.click(screen.getByRole("button", { name: "Undo" }));
        await waitFor(() => expect(api.log).toHaveLength(3));
        expect(api.log).toEqual([
            ["POST", SESSION, 1, CARDS[0].id, "RIGHT"],
            ["POST", SESSION, 2, CARDS[1].id, "LEFT"],
            ["DELETE", SESSION, 2]
        ]);
    });

    it("a slow POST still finishes before the DELETE that undoes it", async () => {
        const api = fakeApi();
        let releasePost;
        api.postSwipe.mockImplementation((sessionId, swipe) => new Promise((resolve) => {
            releasePost = () => {
                api.log.push(["POST", sessionId, swipe.seq]);
                resolve({});
            };
        }));
        const user = userEvent.setup();
        render(<App api={api} />);
        await screen.findByText("Đã lưu vào MongoDB.");
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        await user.click(screen.getByRole("button", { name: "Undo" }));
        expect(screen.getByText("Đang lưu…")).toBeInTheDocument();
        expect(api.deleteSwipe).not.toHaveBeenCalled();
        await act(async () => releasePost());
        await waitFor(() => expect(api.log).toEqual([["POST", SESSION, 1], ["DELETE", SESSION, 1]]));
        expect(await screen.findByText("Đã lưu vào MongoDB.")).toBeInTheDocument();
    });

    it("after a failed write it stops syncing and offers a resync", async () => {
        const api = fakeApi({ fail: { post: true } });
        const user = userEvent.setup();
        render(<App api={api} />);
        await screen.findByText("Đã lưu vào MongoDB.");
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Out of order: expected seq 1");
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        await user.click(screen.getByRole("button", { name: "Undo" }));
        expect(api.postSwipe).toHaveBeenCalledTimes(1);
        expect(api.deleteSwipe).not.toHaveBeenCalled();

        api.postSwipe.mockResolvedValue({});
        await user.click(screen.getByRole("button", { name: "Đồng bộ lại" }));
        await screen.findByText("Đã lưu vào MongoDB.");
        expect(api.fetchCards).toHaveBeenCalledTimes(2);
        expect(cardTitle()).toBe(CARDS[0].name); // server state: nothing saved
    });

    it("falls back to the bundled deck when the API is unreachable", async () => {
        const api = fakeApi({ fail: { load: true } });
        const user = userEvent.setup();
        render(<App api={api} />);
        expect(await screen.findByText(/Offline/)).toBeInTheDocument();
        expect(cardTitle()).toBe(DEFAULT_CARDS[0].name);
        await user.click(screen.getByRole("button", { name: /Dừng lại/ }));
        expect(api.postSwipe).not.toHaveBeenCalled();
    });

    it("starts a new session when the saved stack does not fit the deck", async () => {
        const api = fakeApi({ history: [{ seq: 1, cardId: "ghost-card", direction: "LEFT" }] });
        render(<App api={api} />);
        expect(await screen.findByText(/không khớp bộ bài mới/)).toBeInTheDocument();
        expect(api.replaceSessionId).toHaveBeenCalledTimes(1);
        expect(cardTitle()).toBe(CARDS[0].name);
    });

    it("reset clears the server session and reloads", async () => {
        const api = fakeApi();
        const user = userEvent.setup();
        render(<App api={api} />);
        await screen.findByText("Đã lưu vào MongoDB.");
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        await user.click(screen.getByRole("button", { name: "Chơi lại từ đầu" }));
        await screen.findByText("Đã lưu vào MongoDB.");
        // The queued POST lands before the session is cleared, never after it.
        expect(api.log).toEqual([["POST", SESSION, 1, CARDS[0].id, "RIGHT"], ["RESET", SESSION]]);
        expect(api.fetchCards).toHaveBeenCalledTimes(2);
    });

    // Strict Mode mounts, cancels and re-mounts: attempt #1 is aborted and,
    // in these tests, answers AFTER attempt #2 has already rendered.
    function slowFirstAttempt(api, firstAnswer) {
        let calls = 0;
        api.fetchCards.mockImplementation(async () => {
            calls += 1;
            if (calls > 1) return CARDS;
            await new Promise((resolve) => setTimeout(resolve, 30));
            return firstAnswer();
        });
    }
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 80)));

    it("Strict Mode: a late failure of the cancelled load does not switch to offline", async () => {
        const api = fakeApi();
        slowFirstAttempt(api, () => {
            throw new Error("late failure");
        });
        render(<StrictMode><App api={api} /></StrictMode>);
        await screen.findByText("Đã lưu vào MongoDB.");
        await settle();
        expect(screen.queryByText(/Offline/)).toBeNull();
        expect(screen.getByText("Đã lưu vào MongoDB.")).toBeInTheDocument();
    });

    it("Strict Mode: the cancelled load has no side effects (session id kept)", async () => {
        const api = fakeApi();
        // Attempt #1 would see a mismatching history and replace the session.
        api.fetchSwipes.mockImplementation(async (sessionId, signal) =>
            signal?.aborted ? [{ seq: 1, cardId: "ghost-card", direction: "LEFT" }] : []);
        slowFirstAttempt(api, () => CARDS);
        render(<StrictMode><App api={api} /></StrictMode>);
        await screen.findByText("Đã lưu vào MongoDB.");
        await settle();
        expect(api.replaceSessionId).not.toHaveBeenCalled();
        expect(screen.queryByText(/không khớp/)).toBeNull();
    });
});
