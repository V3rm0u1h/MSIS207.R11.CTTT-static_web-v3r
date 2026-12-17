import { useEffect, useRef, useState } from "react";
import * as defaultApi from "../api/deckApi.js";
import { DEFAULT_CARDS } from "../deck/cards.js";
import { createDeckState, hydrateDeckState } from "../deck/deckReducer.js";

/**
 * Loads the deck + this browser's saved undo stack from the API, then mirrors
 * every swipe / undo back to it.
 *
 * Load (one AbortController per attempt; cleanup aborts it, and the
 * signal.aborted guard stops a late answer from a cancelled attempt — Strict
 * Mode's double effect, or a resync — from overwriting newer state):
 *   status "loading" → "online"  (server deck + hydrated stack)
 *                    → "offline" (API unreachable: bundled deck, nothing saved)
 *
 * Writes go through ONE promise chain, so a swipe's POST always finishes
 * before the undo's DELETE that follows it, the same order as the local stack.
 * After the first failed write, syncing stops (later writes would build on a
 * state the server never saw) and the UI offers a resync from the server.
 */
export function usePersistentDeck(api = defaultApi) {
    const [attempt, setAttempt] = useState(0);
    const [load, setLoad] = useState({ status: "loading", attempt: 0 });
    const [sync, setSync] = useState({ pending: 0, error: null });
    const chain = useRef(Promise.resolve());
    const broken = useRef(false);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        broken.current = false;
        chain.current = Promise.resolve();

        async function loadDeck() {
            try {
                let sessionId = api.loadOrCreateSessionId();
                const cards = await api.fetchCards(signal);
                const history = await api.fetchSwipes(sessionId, signal);
                // Cancelled while waiting: no side effect at all from here on
                // (not even replacing the stored session id below).
                if (signal.aborted) return;
                let initialState;
                let notice = null;
                try {
                    initialState = hydrateDeckState(cards, history);
                } catch {
                    // The saved stack no longer fits this deck (deck changed on
                    // the server): start a clean session instead of guessing.
                    sessionId = api.replaceSessionId();
                    initialState = createDeckState(cards);
                    notice = "Tiến trình đã lưu không khớp bộ bài mới — bắt đầu phiên mới.";
                }
                setLoad({ status: "online", attempt, cards, initialState, sessionId, notice });
                setSync({ pending: 0, error: null });
            } catch (error) {
                if (signal.aborted) return;
                setLoad({
                    status: "offline",
                    attempt,
                    cards: DEFAULT_CARDS,
                    initialState: createDeckState(DEFAULT_CARDS),
                    reason: error instanceof Error ? error.message : String(error)
                });
            }
        }

        loadDeck();
        return () => controller.abort();
    }, [api, attempt]);

    function enqueue(task) {
        if (load.status !== "online" || broken.current) return;
        setSync((s) => ({ ...s, pending: s.pending + 1 }));
        chain.current = chain.current
            .then(() => (broken.current ? undefined : task()))
            .then(
                () => setSync((s) => ({ ...s, pending: s.pending - 1 })),
                (error) => {
                    broken.current = true;
                    setSync((s) => ({
                        pending: s.pending - 1,
                        error: error instanceof Error ? error.message : String(error)
                    }));
                }
            );
    }

    /** Re-read everything from the server (discards unsynced local changes). */
    function resync() {
        setLoad((current) => ({ ...current, status: "loading" }));
        setAttempt((n) => n + 1);
    }

    return {
        load,
        sync,
        onSwipe: (swipe) => enqueue(() => api.postSwipe(load.sessionId, swipe)),
        onUndo: (swipe) => enqueue(() => api.deleteSwipe(load.sessionId, swipe.seq)),
        async reset() {
            if (load.status === "online") {
                // Let queued writes land first, so none of them re-creates a
                // swipe after the session was cleared.
                await chain.current;
                try {
                    await api.deleteSession(load.sessionId);
                } catch (error) {
                    setSync((s) => ({ ...s, error: error instanceof Error ? error.message : String(error) }));
                    return;
                }
            }
            resync();
        },
        resync
    };
}
