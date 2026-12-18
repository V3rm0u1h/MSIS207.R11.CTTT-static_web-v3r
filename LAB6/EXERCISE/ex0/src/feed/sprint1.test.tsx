import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<typeof import("../lib/api")>()), setReaction: vi.fn() }));
vi.mock("../lib/firebase", () => ({ getIdToken: vi.fn(async () => "t") }));

import { setReaction } from "../lib/api";
import { PostCard } from "./PostCard";
import { StoriesStrip } from "../stories/StoriesStrip";
import { CASE_STORIES } from "../data/caseStories";

beforeEach(() => {
    vi.mocked(setReaction).mockReset();
});

function card(overrides = {}, viewerUid: string | null = "viewer") {
    const post = makePost({ authorName: "Ana", authorUid: "ana", ...overrides });
    const onUpdated = vi.fn();
    const onRequireSignIn = vi.fn();
    render(<PostCard post={post} viewerUid={viewerUid} onUpdated={onUpdated} onRequireSignIn={onRequireSignIn} />);
    return { post, onUpdated, onRequireSignIn, user: userEvent.setup() };
}

describe("PostCard reactions (Like / Verify / Share)", () => {
    it("are <button>s with aria-pressed reflecting the viewer and counts in aria-label", () => {
        card({ likedBy: ["viewer", "x"], verifiedBy: [] });
        const like = screen.getByRole("button", { name: "Like Ana's evidence, 2 likes" });
        const verify = screen.getByRole("button", { name: "Verify Ana's evidence, 0 verifications" });
        const share = screen.getByRole("button", { name: "Share Ana's evidence" });
        for (const b of [like, verify, share]) expect(b.tagName).toBe("BUTTON");
        expect(like).toHaveAttribute("aria-pressed", "true");
        expect(verify).toHaveAttribute("aria-pressed", "false");
        expect(share).toHaveAttribute("aria-pressed", "false");
    });

    it("toggles a like through the API and hands the server's post to onUpdated", async () => {
        const { post, onUpdated, user } = card();
        const updated = { ...post, likedBy: ["viewer"], rev: 1 };
        vi.mocked(setReaction).mockResolvedValue(updated);
        await user.click(screen.getByRole("button", { name: /^Like/ }));
        expect(setReaction).toHaveBeenCalledWith(post._id, "likes", true);
        expect(onUpdated).toHaveBeenCalledWith(updated);
    });

    it("un-likes when already pressed", async () => {
        const { post, user } = card({ likedBy: ["viewer"] });
        vi.mocked(setReaction).mockResolvedValue({ ...post, likedBy: [], rev: 1 });
        await user.click(screen.getByRole("button", { name: /^Like/ }));
        expect(setReaction).toHaveBeenCalledWith(post._id, "likes", false);
    });

    it("signed-out viewers are asked to sign in instead of calling the API", async () => {
        const { onRequireSignIn, user } = card({}, null);
        await user.click(screen.getByRole("button", { name: /^Verify/ }));
        expect(onRequireSignIn).toHaveBeenCalledTimes(1);
        expect(setReaction).not.toHaveBeenCalled();
    });

    it("hides Verify on the viewer's own post", () => {
        card({ authorUid: "viewer", verifiedBy: ["a"] });
        expect(screen.queryByRole("button", { name: /^Verify/ })).toBeNull();
        expect(screen.getByText("Your evidence · 1 verification")).toBeInTheDocument();
    });

    it("announces a failed toggle", async () => {
        const { user } = card();
        vi.mocked(setReaction).mockRejectedValue(new Error("500"));
        await user.click(screen.getByRole("button", { name: /^Verify/ }));
        expect(screen.getByRole("alert")).toHaveTextContent("Could not update your verification.");
    });

    it("visible button text is contained in each accessible name (label in name)", () => {
        card({ likedBy: ["a"] });
        for (const name of ["Like", "Verify", "Share"]) {
            const button = screen.getByRole("button", { name: new RegExp(`^${name} `) });
            expect(button.textContent?.replace(/[^A-Za-z ]/g, "").trim()).toBe(name);
        }
    });

    it("Share copies the permalink and becomes pressed", async () => {
        const { post, user } = card();
        const writeText = vi.spyOn(navigator.clipboard, "writeText");
        await user.click(screen.getByRole("button", { name: "Share Ana's evidence" }));
        expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/#post-${post._id}`);
        expect(screen.getByRole("button", { name: "Share Ana's evidence, link shared" })).toHaveAttribute("aria-pressed", "true");
    });
});

describe("StoriesStrip", () => {
    it("renders every sourced story in timeline order as a disclosure button", () => {
        render(<StoriesStrip />);
        const buttons = within(screen.getByRole("list", { name: "Case stories" })).getAllByRole("button");
        expect(buttons).toHaveLength(CASE_STORIES.length);
        // Name starts with the visible title (WCAG 2.5.3), then the date.
        buttons.forEach((b, i) => {
            const story = CASE_STORIES[i]!;
            expect(b).toHaveAccessibleName(expect.stringMatching(new RegExp(`^${story.title}, `)));
            expect(b).not.toHaveAttribute("aria-label");
        });
        for (const b of buttons) expect(b).toHaveAttribute("aria-expanded", "false");
    });

    it("opens the panel for a story with its cited sources, and toggles closed", async () => {
        const user = userEvent.setup();
        render(<StoriesStrip />);
        const ruling = screen.getByRole("button", { name: /^Permanent ban, 23 Sep/ });
        await user.click(ruling);
        expect(ruling).toHaveAttribute("aria-expanded", "true");
        const panel = screen.getByRole("article", { name: "Permanent ban" });
        expect(ruling).toHaveAttribute("aria-controls", panel.id);
        expect(within(panel).getByRole("link", { name: /KRAFTON permanently bans 2 stream sniping players/ })).toHaveAttribute("rel", "noopener noreferrer");
        expect(within(panel).getByRole("link", { name: /Sports Kyunghyang/ })).toBeInTheDocument();
        await user.click(ruling);
        expect(ruling).toHaveAttribute("aria-expanded", "false");
        expect(panel).not.toBeVisible();
    });

    it("lists where sources disagree instead of resolving it", () => {
        render(<StoriesStrip />);
        expect(screen.getByText(/'The Expendables'/)).toBeInTheDocument();
    });
});
