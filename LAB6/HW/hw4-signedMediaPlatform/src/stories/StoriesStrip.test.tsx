import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StoriesStrip } from "./StoriesStrip";
import { CASE_STORIES } from "../data/caseStories";

function visibleSlide() {
    const slides = screen.getAllByRole("article", { hidden: true }).filter((a) => a.getAttribute("aria-roledescription") === "slide");
    const shown = slides.filter((s) => !s.hidden);
    expect(shown).toHaveLength(1);
    return shown[0]!;
}

describe("Incident Stories carousel (APG carousel, no auto-rotation)", () => {
    it("is a labelled carousel region whose slides are mounted in timeline order", () => {
        render(<StoriesStrip />);
        const carousel = screen.getByRole("region", { name: /^Incident stories/ });
        expect(carousel).toHaveAttribute("aria-roledescription", "carousel");
        const slides = within(carousel).getAllByRole("article", { hidden: true });
        expect(slides.map((s) => s.getAttribute("aria-label"))).toEqual(CASE_STORIES.map((s, i) => `${i + 1} of ${CASE_STORIES.length}: ${s.title}`));
        for (const s of slides) expect(s).toHaveAttribute("aria-roledescription", "slide");
        expect(visibleSlide()).toHaveAccessibleName(`1 of ${CASE_STORIES.length}: ${CASE_STORIES[0]!.title}`);
        expect(screen.getByText(`1 of ${CASE_STORIES.length}`)).toBeInTheDocument();
    });

    it("Next and Previous move one slide, wrap at both ends, and keep focus on the control", async () => {
        const user = userEvent.setup();
        render(<StoriesStrip />);
        const next = screen.getByRole("button", { name: "Next story" });
        const prev = screen.getByRole("button", { name: "Previous story" });
        await user.click(next);
        expect(visibleSlide()).toHaveAccessibleName(`2 of ${CASE_STORIES.length}: ${CASE_STORIES[1]!.title}`);
        expect(next).toHaveFocus();
        await user.click(prev);
        await user.click(prev);
        const last = CASE_STORIES.length;
        expect(visibleSlide()).toHaveAccessibleName(`${last} of ${last}: ${CASE_STORIES[last - 1]!.title}`);
        await user.click(next);
        expect(visibleSlide()).toHaveAccessibleName(`1 of ${last}: ${CASE_STORIES[0]!.title}`);
    });

    it("controls point at the polite live slide container (changes are announced, never auto-rotated)", () => {
        vi.useFakeTimers();
        try {
            render(<StoriesStrip />);
            const before = visibleSlide();
            const container = before.parentElement!;
            expect(container).toHaveAttribute("aria-live", "polite");
            for (const name of ["Next story", "Previous story"]) expect(screen.getByRole("button", { name })).toHaveAttribute("aria-controls", container.id);
            vi.advanceTimersByTime(60_000);
            expect(visibleSlide()).toBe(before);
        } finally {
            vi.useRealTimers();
        }
    });

    it("story bubbles pick a slide; the current bubble has aria-current and its name keeps the visible title", async () => {
        const user = userEvent.setup();
        render(<StoriesStrip />);
        const bubbles = within(screen.getByRole("list", { name: "Case stories" })).getAllByRole("button");
        expect(bubbles).toHaveLength(CASE_STORIES.length);
        bubbles.forEach((b, i) => {
            expect(b).toHaveAccessibleName(expect.stringMatching(new RegExp(`^${CASE_STORIES[i]!.title}, `)));
            expect(b).not.toHaveAttribute("aria-label");
        });
        expect(bubbles[0]).toHaveAttribute("aria-current", "true");
        const ruling = screen.getByRole("button", { name: /^Permanent ban, 23 Sep/ });
        await user.click(ruling);
        expect(ruling).toHaveAttribute("aria-current", "true");
        expect(bubbles[0]).not.toHaveAttribute("aria-current");
        const slide = visibleSlide();
        expect(slide).toHaveAccessibleName(/: Permanent ban$/);
        expect(within(slide).getByRole("link", { name: /KRAFTON permanently bans 2 stream sniping players/ })).toHaveAttribute("rel", "noopener noreferrer");
        expect(within(slide).getByRole("link", { name: /Sports Kyunghyang/ })).toBeInTheDocument();
    });

    it("lists where sources disagree instead of resolving it", () => {
        render(<StoriesStrip />);
        expect(screen.getByText(/'The Expendables'/)).toBeInTheDocument();
    });
});
