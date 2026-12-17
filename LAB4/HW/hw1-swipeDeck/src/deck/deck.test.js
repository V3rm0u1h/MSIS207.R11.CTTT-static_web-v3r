import { describe, expect, it } from "vitest";
import { assertCard, assertDeck, DEFAULT_CARDS } from "./cards.js";
import { createDeckState, deckReducer, hydrateDeckState } from "./deckReducer.js";
import { cardImpact, deriveScore, LOST_CHANCE_PENALTY, swipePoints, WISE_EXIT_BONUS } from "./score.js";
import * as Q from "./swipeQueue.js";
import * as S from "./undoStack.js";

const card = (id, myTries, rivalTries) => ({ id, name: `Card ${id}`, tagline: "t", myTries, rivalTries });
const RED = card("red", 100, 1); //   10 vs 50  → red flag
const FAIR = card("fair", 30, 0); //  3 vs 0   → not a red flag
const DECK = [RED, FAIR, card("c", 1, 0)];

const run = (state, ...actions) => actions.reduce(deckReducer, state);
const SWIPE = (direction) => ({ type: "SWIPE", direction });
const UNDO = { type: "UNDO" };

describe("UndoStack (LIFO)", () => {
    it("pops items in reverse push order", () => {
        let stack = S.createUndoStack();
        for (const item of ["a", "b", "c"]) stack = S.push(stack, item);
        const popped = [];
        while (!S.isEmpty(stack)) {
            const result = S.pop(stack);
            popped.push(result.item);
            stack = result.stack;
        }
        expect(popped).toEqual(["c", "b", "a"]);
    });

    it("is immutable: push and pop return new frozen stacks", () => {
        const empty = S.createUndoStack();
        const one = S.push(empty, "a");
        expect(S.size(empty)).toBe(0);
        expect(S.size(one)).toBe(1);
        expect(Object.isFrozen(one) && Object.isFrozen(one.items)).toBe(true);
        expect(() => one.items.push("x")).toThrow(TypeError);
    });

    it("pop / peek on an empty stack are safe no-ops", () => {
        const empty = S.createUndoStack();
        expect(S.pop(empty)).toEqual({ stack: empty, item: undefined });
        expect(S.peek(empty)).toBeUndefined();
    });

    it("rejects bad input (Rule 2)", () => {
        expect(() => S.createUndoStack("abc")).toThrow(TypeError);
        expect(() => S.push({}, 1)).toThrow(TypeError);
        expect(() => S.push(S.createUndoStack(), undefined)).toThrow(TypeError);
    });
});

describe("SwipeQueue (FIFO)", () => {
    it("dequeues from the front and requeueFront restores it", () => {
        const queue = Q.createSwipeQueue(["a", "b"]);
        const { queue: rest, item } = Q.dequeue(queue);
        expect(item).toBe("a");
        expect(Q.toArray(Q.requeueFront(rest, item))).toEqual(["a", "b"]);
        expect(Q.toArray(queue)).toEqual(["a", "b"]); // untouched
    });

    it("dequeue on an empty queue is a no-op", () => {
        const empty = Q.createSwipeQueue();
        expect(Q.dequeue(empty)).toEqual({ queue: empty, item: undefined });
    });
});

describe("deckReducer", () => {
    it("a swipe moves the front card onto the undo stack with a 1-based seq", () => {
        const state = run(createDeckState(DECK), SWIPE("LEFT"), SWIPE("RIGHT"));
        expect(Q.front(state.queue).id).toBe("c");
        expect(S.toArray(state.undo).map((s) => [s.seq, s.card.id, s.direction])).toEqual([
            [1, "red", "LEFT"],
            [2, "fair", "RIGHT"]
        ]);
    });

    it("undo restores cards strictly last-in first-out", () => {
        let state = run(createDeckState(DECK), SWIPE("LEFT"), SWIPE("RIGHT"), SWIPE("LEFT"));
        const fronts = [];
        for (let i = 0; i < 3; i += 1) {
            state = deckReducer(state, UNDO);
            fronts.push(Q.front(state.queue).id);
        }
        expect(fronts).toEqual(["c", "fair", "red"]);
        expect(Q.toArray(state.queue).map((c) => c.id)).toEqual(["red", "fair", "c"]);
    });

    it("keeps every card in exactly one structure across a long random sequence", () => {
        let state = createDeckState(DEFAULT_CARDS);
        let seed = 7;
        const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 500; i += 1) {
            const roll = random();
            state = deckReducer(state, roll < 0.35 ? UNDO : SWIPE(roll < 0.7 ? "LEFT" : "RIGHT"));
            const ids = [...Q.toArray(state.queue), ...S.toArray(state.undo).map((s) => s.card)].map((c) => c.id);
            expect(ids.sort()).toEqual(DEFAULT_CARDS.map((c) => c.id).sort());
            expect(S.toArray(state.undo).map((s) => s.seq)).toEqual(
                S.toArray(state.undo).map((_, index) => index + 1)
            );
        }
    });

    it("swiping an empty deck or undoing an empty stack returns the same state", () => {
        const start = createDeckState(DECK);
        expect(deckReducer(start, UNDO)).toBe(start);
        const done = run(start, SWIPE("LEFT"), SWIPE("LEFT"), SWIPE("LEFT"));
        expect(deckReducer(done, SWIPE("RIGHT"))).toBe(done);
    });

    it("rejects unknown actions and directions (Rule 2)", () => {
        const start = createDeckState(DECK);
        expect(() => deckReducer(start, { type: "SHUFFLE" })).toThrow(TypeError);
        expect(() => deckReducer(start, SWIPE("UP"))).toThrow(TypeError);
        expect(() => deckReducer(start, null)).toThrow(TypeError);
    });

    it("hydrates from a saved history and refuses one that does not match the deck", () => {
        const state = hydrateDeckState(DECK, [
            { cardId: "red", direction: "LEFT" },
            { cardId: "fair", direction: "RIGHT" }
        ]);
        expect(Q.front(state.queue).id).toBe("c");
        expect(S.size(state.undo)).toBe(2);
        expect(() => hydrateDeckState(DECK, [{ cardId: "fair", direction: "LEFT" }])).toThrow(TypeError);
        expect(() => hydrateDeckState(DECK, [{ cardId: "red", direction: "UP" }])).toThrow(TypeError);
    });
});

describe("asymmetric score (derived)", () => {
    it("uses the LAB3 weights: 100 tries × 0.1 lose to 1 try × 50", () => {
        expect(cardImpact(RED)).toEqual({ myImpact: 10, rivalImpact: 50, isRedFlag: true });
        expect(cardImpact(FAIR).isRedFlag).toBe(false);
    });

    it("scores the two directions on different scales", () => {
        expect(swipePoints(RED, "RIGHT")).toBe(-40);
        expect(swipePoints(RED, "LEFT")).toBe(WISE_EXIT_BONUS);
        expect(swipePoints(FAIR, "RIGHT")).toBe(3);
        expect(swipePoints(FAIR, "LEFT")).toBe(-LOST_CHANCE_PENALTY);
    });

    it("derives every metric from the swipes alone", () => {
        const swipes = [
            { card: RED, direction: "RIGHT" },
            { card: FAIR, direction: "RIGHT" },
            { card: RED, direction: "LEFT" }
        ];
        expect(deriveScore(swipes)).toEqual({
            swiped: 3, kept: 2, released: 1, wiseExits: 1,
            wastedEffort: 10, myImpact: 13, rivalImpact: 50, score: -27
        });
    });

    it("an undo gives back exactly the previous score", () => {
        const start = createDeckState(DECK);
        const one = run(start, SWIPE("RIGHT"));
        const two = run(one, SWIPE("RIGHT"));
        expect(deriveScore(S.toArray(run(two, UNDO).undo))).toEqual(deriveScore(S.toArray(one.undo)));
    });

    it("has no floating-point noise", () => {
        const swipes = [1, 2, 3].map((n) => ({ card: card(`f${n}`, 1, 0), direction: "RIGHT" }));
        expect(deriveScore(swipes).score).toBe(0.3);
    });
});

describe("card type guards (Rule 2)", () => {
    it.each([
        ["null", null],
        ["array", []],
        ["bad id", { ...FAIR, id: "<b>x</b>" }],
        ["empty name", { ...FAIR, name: "  " }],
        ["negative tries", { ...FAIR, myTries: -1 }],
        ["string tries", { ...FAIR, rivalTries: "1" }],
        ["NaN tries", { ...FAIR, myTries: Number.NaN }]
    ])("rejects %s", (_, value) => {
        expect(() => assertCard(value)).toThrow(TypeError);
    });

    it("drops unknown fields and rejects duplicate ids", () => {
        expect(assertCard({ ...FAIR, extra: "x" })).not.toHaveProperty("extra");
        expect(() => assertDeck([FAIR, FAIR])).toThrow(/Duplicate/);
    });
});
