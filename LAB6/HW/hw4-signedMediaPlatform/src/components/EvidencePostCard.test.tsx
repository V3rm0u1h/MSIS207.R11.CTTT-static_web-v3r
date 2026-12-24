import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { makePost } from "../test/fixtures";
import type { Post } from "../feed/types";
import { EvidencePostCard } from "./EvidencePostCard";

const MEDIA = "https://cdn.example/demo/image/upload/v1/evidence-feed/ana/00000000-0000-4000-8000-000000000001.png";
const post = (overrides: Partial<Post> = {}) =>
    makePost({ authorName: "Ana", caption: "Second notice names HIMASS and TANVUU", mediaUrl: MEDIA, createdAt: "2026-12-18T10:05:00.000Z", ...overrides });

/** A stateful parent, as PostCard is: the card itself owns no verification state. */
function Harness({ initial = false, value = post() }: { initial?: boolean; value?: Post }) {
    const [verified, setVerified] = useState(initial);
    return <EvidencePostCard post={value} verified={verified} onToggleVerified={setVerified} />;
}

let consoleSpies: MockInstance[] = [];
beforeEach(() => {
    consoleSpies = (["log", "info", "debug", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
});
afterEach(() => {
    // "Zero console debugging artifacts": nothing is printed, including React key or prop warnings.
    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
});

describe("EvidencePostCard (HW4 contract)", () => {
    it("is an article named by its h3 author, with a machine-readable time, a lazy image and the caption", () => {
        render(<Harness />);
        const card = screen.getByRole("article", { name: "Ana" });
        expect(within(card).getByRole("heading", { level: 3, name: "Ana" })).toBeInTheDocument();
        const time = card.querySelector("time");
        expect(time).toHaveAttribute("dateTime", "2026-12-18T10:05:00.000Z");
        expect(time).toHaveTextContent("18 Dec 2026, 10:05 UTC");
        const img = within(card).getByRole("img");
        expect(img).toHaveAttribute("loading", "lazy");
        expect(img).toHaveAttribute("src", MEDIA);
        expect(img).toHaveClass("media-preview");
        expect(within(card).getByText("Second notice names HIMASS and TANVUU").tagName).toBe("P");
    });

    it("the alt text does not repeat the caption (screen readers would hear it twice)", () => {
        render(<Harness />);
        const img = screen.getByRole("img");
        expect(img).toHaveAccessibleName("Evidence photo posted by Ana");
        expect(img.getAttribute("alt")).not.toContain("Second notice");
    });

    it("toggle: aria-pressed carries the state while the label stays 'Verify Evidence' (APG button pattern)", async () => {
        const user = userEvent.setup();
        render(<Harness />);
        const button = screen.getByRole("button", { name: "Verify Evidence" });
        expect(button).toHaveAttribute("aria-pressed", "false");
        expect(screen.queryByText("Evidence Verified")).toBeNull();
        await user.click(button);
        expect(button).toHaveAttribute("aria-pressed", "true");
        expect(button).toHaveAccessibleName("Verify Evidence");
        expect(screen.getByText("Evidence Verified")).toBeInTheDocument();
        button.focus();
        await user.keyboard(" ");
        expect(button).toHaveAttribute("aria-pressed", "false");
        await user.keyboard("{Enter}");
        expect(button).toHaveAttribute("aria-pressed", "true");
    });

    it("the toggle is described by the author and the verification count", () => {
        render(<Harness value={post({ verifiedBy: ["a", "b"] })} />);
        expect(screen.getByRole("button", { name: "Verify Evidence" })).toHaveAccessibleDescription("Ana 2 verifications");
    });

    it("the viewer's own post shows the count instead of a toggle", () => {
        render(<EvidencePostCard post={post({ verifiedBy: ["a"] })} verified={false} onToggleVerified={null} />);
        expect(screen.queryByRole("button")).toBeNull();
        expect(screen.getByText("Your evidence · 1 verification")).toBeInTheDocument();
    });

    it("renders in a keyed list without warnings, and a text-only post has no image", () => {
        const posts = [post(), post({ mediaUrl: null })];
        render(
            <ol>
                {posts.map((p) => (
                    <li key={p._id}>
                        <EvidencePostCard post={p} verified={false} onToggleVerified={() => {}} />
                    </li>
                ))}
            </ol>
        );
        expect(screen.getAllByRole("article")).toHaveLength(2);
        expect(screen.getAllByRole("img")).toHaveLength(1);
    });

    it("state lives in the parent: a re-render with a new post object keeps the viewer's verification", async () => {
        const user = userEvent.setup();
        const value = post();
        const { rerender } = render(<Harness value={value} />);
        await user.click(screen.getByRole("button", { name: "Verify Evidence" }));
        rerender(<Harness value={{ ...value, rev: value.rev + 1, likedBy: ["x"] }} />);
        expect(screen.getByRole("button", { name: "Verify Evidence" })).toHaveAttribute("aria-pressed", "true");
    });
});
