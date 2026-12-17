import { useId, useRef, useState } from "react";
import { assertDeck, DIRECTION_LABELS } from "../deck/cards.js";
import { createDeckState, deckReducer } from "../deck/deckReducer.js";
import { deriveScore, formatNumber, swipePoints } from "../deck/score.js";
import * as Q from "../deck/swipeQueue.js";
import * as S from "../deck/undoStack.js";
import { useDeckKeyboard } from "../hooks/useSwipeInput.js";
import ScoreBoard from "./ScoreBoard.jsx";
import SwipeCard from "./SwipeCard.jsx";
import "./SwipeDeck.css";

/**
 * Card-swipe deck. Stored state: the queue + undo stack (deckReducer). All
 * metrics are derived from the undo stack on every render.
 *
 * Optional callbacks report what really changed, after the state update:
 *   onSwipe(swipe)  — a card left the queue   (swipe = { seq, card, direction })
 *   onUndo(swipe)   — the top swipe was popped and its card is back in front
 */
export default function SwipeDeck({ cards, initialState, onSwipe, onUndo }) {
    const deck = assertDeck(cards);
    for (const [name, fn] of [["onSwipe", onSwipe], ["onUndo", onUndo]]) {
        if (fn !== undefined && typeof fn !== "function") {
            throw new TypeError(`${name} must be a function when given`);
        }
    }

    const [state, setState] = useState(() => initialState ?? createDeckState(deck));
    // Latest state, written synchronously, so two commands in the same tick
    // compose (the second sees the first) instead of both reading one render.
    const latest = useRef(state);
    const [announcement, setAnnouncement] = useState("");

    const titleId = useId();
    const historyId = useId();

    function run(action) {
        const prev = latest.current;
        const next = deckReducer(prev, action);
        if (next === prev) {
            setAnnouncement(action.type === "UNDO" ? "Nothing to undo." : "The deck is empty.");
            return;
        }
        latest.current = next;
        setState(next);
        if (action.type === "SWIPE") {
            const swipe = S.peek(next.undo);
            setAnnouncement(`${DIRECTION_LABELS[swipe.direction]}: ${swipe.card.name}.`);
            onSwipe?.(swipe);
        } else if (action.type === "UNDO") {
            const swipe = S.peek(prev.undo);
            setAnnouncement(`Undo: ${swipe.card.name} is back on top.`);
            onUndo?.(swipe);
        }
    }

    const swipe = (direction) => run({ type: "SWIPE", direction });
    const undo = () => run({ type: "UNDO" });

    useDeckKeyboard((command) => (command === "UNDO" ? undo() : swipe(command)));

    // ---- derived, never stored ----
    const swipes = S.toArray(state.undo);
    const metrics = deriveScore(swipes);
    const current = Q.front(state.queue);
    const remaining = Q.length(state.queue);
    const canUndo = !S.isEmpty(state.undo);

    return (
        <article className="swipe-deck" aria-labelledby={titleId}>
            <header className="swipe-deck__header">
                <h2 id={titleId}>Card-Swipe Deck</h2>
                <p>
                    Kéo thẻ sang trái để <strong>Dừng lại</strong>, sang phải để <strong>Cố thêm</strong>.
                    Phím ← / →, hoặc U / Ctrl+Z để hoàn tác.
                </p>
            </header>

            <section className="panel swipe-deck__stage" aria-label="Current card">
                {current ? (
                    // key: a new card gets a fresh gesture state (no leftover drag offset).
                    <SwipeCard key={current.id} card={current} onSwipe={swipe} />
                ) : (
                    <p className="swipe-deck__done">
                        Hết thẻ! Final score: <strong>{formatNumber(metrics.score)}</strong>
                    </p>
                )}
                <menu className="swipe-deck__controls" aria-label="Deck controls">
                    <li>
                        <button type="button" data-command="LEFT" disabled={!current} onClick={() => swipe("LEFT")}>
                            <span aria-hidden="true">← </span>Dừng lại
                        </button>
                    </li>
                    <li>
                        <button type="button" data-command="UNDO" disabled={!canUndo} onClick={undo}>
                            Undo
                        </button>
                    </li>
                    <li>
                        <button type="button" data-command="RIGHT" disabled={!current} onClick={() => swipe("RIGHT")}>
                            Cố thêm<span aria-hidden="true"> →</span>
                        </button>
                    </li>
                </menu>
                <p className="swipe-deck__status" role="status" aria-live="polite">{announcement}</p>
            </section>

            <ScoreBoard metrics={metrics} remaining={remaining} />

            <section className="panel swipe-deck__history" aria-labelledby={historyId}>
                <h2 id={historyId}>Undo stack</h2>
                {swipes.length === 0 ? (
                    <p>No swipes yet.</p>
                ) : (
                    // Newest first: the top of the LIFO stack is what Undo restores.
                    <ol reversed>
                        {[...swipes].reverse().map((entry) => (
                            <li key={entry.seq} data-seq={entry.seq} data-direction={entry.direction}>
                                {DIRECTION_LABELS[entry.direction]} · {entry.card.name} ·{" "}
                                {formatNumber(swipePoints(entry.card, entry.direction))} pts
                            </li>
                        ))}
                    </ol>
                )}
            </section>
        </article>
    );
}
