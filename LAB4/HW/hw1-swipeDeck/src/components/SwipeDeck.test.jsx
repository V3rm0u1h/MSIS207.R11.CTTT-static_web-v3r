import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SwipeDeck from "./SwipeDeck.jsx";

const card = (id, myTries, rivalTries, name = `Card ${id}`) => ({ id, name, tagline: `About ${id}`, myTries, rivalTries });
const DECK = [card("red", 100, 1, "Red flag"), card("fair", 30, 0, "Fair one"), card("last", 5, 0, "Last one")];

const currentCardName = () => screen.getByRole("region", { name: "Current card" }).querySelector("h3")?.textContent ?? null;
const metric = (name) => document.querySelector(`[data-metric="${name}"]`).textContent;
const press = (key, init = {}) => act(() => {
    fireEvent.keyDown(window, { key, ...init });
});

describe("SwipeDeck — buttons", () => {
    it("swipes with the buttons and restores LIFO with Undo", async () => {
        const user = userEvent.setup();
        render(<SwipeDeck cards={DECK} />);
        expect(currentCardName()).toBe("Red flag");

        await user.click(screen.getByRole("button", { name: /Dừng lại/ }));
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        expect(currentCardName()).toBe("Last one");
        expect(metric("score")).toBe("13"); // +10 wise exit, +3 fair keep

        await user.click(screen.getByRole("button", { name: "Undo" }));
        expect(currentCardName()).toBe("Fair one");
        expect(metric("score")).toBe("10");
        await user.click(screen.getByRole("button", { name: "Undo" }));
        expect(currentCardName()).toBe("Red flag");
        expect(metric("score")).toBe("0");
        expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    });

    it("shows the final score and disables swiping when the deck is empty", async () => {
        const user = userEvent.setup();
        render(<SwipeDeck cards={DECK} />);
        for (let i = 0; i < 3; i += 1) await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        expect(screen.getByText(/Hết thẻ!/)).toHaveTextContent("Final score: -36");
        expect(screen.getByRole("button", { name: /Cố thêm/ })).toBeDisabled();
        expect(screen.getByRole("button", { name: /Dừng lại/ })).toBeDisabled();
    });

    it("lists the undo stack newest first and announces each action", async () => {
        const user = userEvent.setup();
        render(<SwipeDeck cards={DECK} />);
        await user.click(screen.getByRole("button", { name: /Dừng lại/ }));
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        const items = within(screen.getByRole("region", { name: "Undo stack" })).getAllByRole("listitem");
        expect(items.map((li) => li.dataset.seq)).toEqual(["2", "1"]);
        expect(screen.getByRole("status")).toHaveTextContent("Cố thêm: Fair one.");
        await user.click(screen.getByRole("button", { name: "Undo" }));
        expect(screen.getByRole("status")).toHaveTextContent("Undo: Fair one is back on top.");
    });
});

describe("SwipeDeck — keyboard", () => {
    it("swipes with the arrow keys and undoes with U and Ctrl+Z", () => {
        render(<SwipeDeck cards={DECK} />);
        press("ArrowLeft");
        press("ArrowRight");
        expect(currentCardName()).toBe("Last one");
        press("u");
        expect(currentCardName()).toBe("Fair one");
        press("z", { ctrlKey: true });
        expect(currentCardName()).toBe("Red flag");
    });

    it("two key presses in the same tick both apply (no stale state)", () => {
        render(<SwipeDeck cards={DECK} />);
        act(() => {
            fireEvent.keyDown(window, { key: "ArrowLeft" });
            fireEvent.keyDown(window, { key: "ArrowLeft" });
        });
        expect(currentCardName()).toBe("Last one");
        expect(metric("swiped")).toBe("2");
    });

    it("ignores arrows typed into a text field (input isolation)", () => {
        render(
            <>
                <label>Note <input /></label>
                <SwipeDeck cards={DECK} />
            </>
        );
        const input = screen.getByLabelText("Note");
        act(() => {
            fireEvent.keyDown(input, { key: "ArrowLeft" });
            fireEvent.keyDown(input, { key: "u" });
        });
        expect(currentCardName()).toBe("Red flag");
    });

    it("ignores auto-repeat so holding an arrow does not drain the deck", () => {
        render(<SwipeDeck cards={DECK} />);
        press("ArrowRight");
        press("ArrowRight", { repeat: true });
        press("ArrowRight", { repeat: true });
        expect(metric("swiped")).toBe("1");
    });

    it("removes its window listener on unmount", () => {
        const removeSpy = vi.spyOn(window, "removeEventListener");
        const { unmount } = render(<SwipeDeck cards={DECK} />);
        unmount();
        expect(removeSpy.mock.calls.some(([type]) => type === "keydown")).toBe(true);
        removeSpy.mockRestore();
    });
});

describe("SwipeDeck — pointer", () => {
    const drag = (element, fromX, toX, { cancel = false, pointerId = 1 } = {}) => act(() => {
        fireEvent.pointerDown(element, { pointerId, clientX: fromX, button: 0, isPrimary: true });
        fireEvent.pointerMove(element, { pointerId, clientX: toX });
        if (cancel) fireEvent.pointerCancel(element, { pointerId });
        else fireEvent.pointerUp(element, { pointerId, clientX: toX });
    });
    const cardElement = () => screen.getByRole("region", { name: "Current card" }).querySelector("article");

    it("a drag past the threshold swipes in the drag direction", () => {
        render(<SwipeDeck cards={DECK} />);
        drag(cardElement(), 200, 40);
        expect(currentCardName()).toBe("Fair one");
        expect(document.querySelector("[data-seq='1']").dataset.direction).toBe("LEFT");
        drag(cardElement(), 100, 260);
        expect(document.querySelector("[data-seq='2']").dataset.direction).toBe("RIGHT");
    });

    it("a short drag or a cancelled drag snaps back without swiping", () => {
        render(<SwipeDeck cards={DECK} />);
        drag(cardElement(), 200, 150);
        drag(cardElement(), 200, 0, { cancel: true });
        expect(currentCardName()).toBe("Red flag");
        expect(metric("swiped")).toBe("0");
        expect(cardElement().style.transform).toBe("translateX(0px) rotate(0deg)");
    });

    it("previews the pending direction while dragging", () => {
        render(<SwipeDeck cards={DECK} />);
        act(() => {
            fireEvent.pointerDown(cardElement(), { pointerId: 1, clientX: 300, button: 0, isPrimary: true });
            fireEvent.pointerMove(cardElement(), { pointerId: 1, clientX: 100 });
        });
        expect(cardElement().dataset.pending).toBe("LEFT");
    });

    it("ignores a second pointer while one drag is active", () => {
        render(<SwipeDeck cards={DECK} />);
        act(() => {
            fireEvent.pointerDown(cardElement(), { pointerId: 1, clientX: 200, button: 0, isPrimary: true });
            fireEvent.pointerDown(cardElement(), { pointerId: 2, clientX: 0, button: 0, isPrimary: false });
            fireEvent.pointerUp(cardElement(), { pointerId: 2, clientX: 400 });
        });
        expect(metric("swiped")).toBe("0");
    });
});

describe("SwipeDeck — callbacks", () => {
    it("reports each swipe and undo with the stack entry", async () => {
        const onSwipe = vi.fn();
        const onUndo = vi.fn();
        const user = userEvent.setup();
        render(<SwipeDeck cards={DECK} onSwipe={onSwipe} onUndo={onUndo} />);
        await user.click(screen.getByRole("button", { name: /Cố thêm/ }));
        await user.click(screen.getByRole("button", { name: "Undo" }));
        await user.click(screen.getByRole("button", { name: "Undo" })); // nothing left: no call
        expect(onSwipe).toHaveBeenCalledTimes(1);
        expect(onSwipe.mock.calls[0][0]).toMatchObject({ seq: 1, direction: "RIGHT", card: { id: "red" } });
        expect(onUndo).toHaveBeenCalledTimes(1);
        expect(onUndo.mock.calls[0][0]).toMatchObject({ seq: 1, card: { id: "red" } });
    });
});

describe("Project Rules", () => {
    const SOURCES = ["SwipeDeck.jsx", "SwipeCard.jsx", "ScoreBoard.jsx", "SyncStatus.jsx", "../App.jsx"]
        .map((file) => readFileSync(`src/components/${file}`, "utf8"))
        .join("\n");

    it("Rules 1 & 3: no div, innerHTML or dangerouslySetInnerHTML in the components", () => {
        expect(SOURCES).not.toMatch(/<div\b/);
        expect(SOURCES).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });

    it("Rule 1: the rendered tree contains no div", () => {
        const { container } = render(<SwipeDeck cards={DECK} />);
        expect(container.querySelector("div")).toBeNull();
    });

    it("Rule 2: rejects an invalid deck or callback", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(() => render(<SwipeDeck cards={null} />)).toThrow(TypeError);
        expect(() => render(<SwipeDeck cards={[{ id: "x" }]} />)).toThrow(TypeError);
        expect(() => render(<SwipeDeck cards={DECK} onSwipe="nope" />)).toThrow(TypeError);
        spy.mockRestore();
    });

    it("Rule 3: an XSS payload in card text renders as plain text", () => {
        const payload = "<img src=x onerror=alert(1)>";
        render(<SwipeDeck cards={[{ ...DECK[0], name: payload, tagline: payload }]} />);
        expect(currentCardName()).toBe(payload);
        expect(document.querySelector("img")).toBeNull();
    });

    it("Rule 4: DOM order follows data order (history newest first, controls in reading order)", () => {
        render(<SwipeDeck cards={DECK} />);
        const commands = within(screen.getByRole("list", { name: "Deck controls" }))
            .getAllByRole("button")
            .map((button) => button.dataset.command);
        expect(commands).toEqual(["LEFT", "UNDO", "RIGHT"]);
    });
});
