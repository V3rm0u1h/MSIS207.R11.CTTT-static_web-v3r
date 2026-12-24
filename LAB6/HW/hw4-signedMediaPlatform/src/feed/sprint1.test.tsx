import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<typeof import("../lib/api")>()), setReaction: vi.fn() }));
vi.mock("../lib/firebase", () => ({ getIdToken: vi.fn(async () => "t") }));

import { setReaction } from "../lib/api";
import { PostCard } from "./PostCard";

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
    it("are <button>s; the toggles carry aria-pressed, Share is a plain action", () => {
        card({ likedBy: ["viewer", "x"], verifiedBy: [] });
        const like = screen.getByRole("button", { name: "Like Ana's evidence, 2 likes" });
        const verify = screen.getByRole("button", { name: "Verify Evidence" });
        const share = screen.getByRole("button", { name: "Share Ana's evidence" });
        for (const b of [like, verify, share]) expect(b.tagName).toBe("BUTTON");
        expect(like).toHaveAttribute("aria-pressed", "true");
        expect(verify).toHaveAttribute("aria-pressed", "false");
        expect(verify).toHaveAccessibleDescription("Ana 0 verifications");
        expect(share).not.toHaveAttribute("aria-pressed");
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

    it("optimistic: aria-pressed and the count change before the server answers", async () => {
        const { post, onUpdated, user } = card({ likedBy: ["x"] });
        let resolve!: (p: typeof post) => void;
        vi.mocked(setReaction).mockReturnValue(new Promise((r) => (resolve = r)));
        await user.click(screen.getByRole("button", { name: /^Like/ }));
        const like = screen.getByRole("button", { name: "Like Ana's evidence, 2 likes" });
        expect(like).toHaveAttribute("aria-pressed", "true");
        expect(like).toHaveAttribute("aria-busy", "true");
        await act(async () => resolve({ ...post, likedBy: ["x", "viewer"], rev: 1 }));
        expect(onUpdated).toHaveBeenCalledWith({ ...post, likedBy: ["x", "viewer"], rev: 1 });
        expect(like).not.toHaveAttribute("aria-busy");
    });

    it("rolls back a failed toggle and announces it", async () => {
        const { onUpdated, user } = card({ verifiedBy: ["x"] });
        let reject!: (e: Error) => void;
        vi.mocked(setReaction).mockReturnValue(new Promise((_r, j) => (reject = j)));
        await user.click(screen.getByRole("button", { name: /^Verify/ }));
        const verify = screen.getByRole("button", { name: "Verify Evidence" });
        expect(verify).toHaveAttribute("aria-pressed", "true");
        expect(verify).toHaveAccessibleDescription("Ana 2 verifications");
        await act(async () => reject(new Error("500")));
        expect(verify).toHaveAttribute("aria-pressed", "false");
        expect(verify).toHaveAccessibleDescription("Ana 1 verification");
        expect(screen.getByRole("alert")).toHaveTextContent("Could not update your verification; it was undone.");
        expect(onUpdated).not.toHaveBeenCalled();
    });

    it("a delta that already contains the optimistic like is not double-counted", async () => {
        const post = makePost({ authorName: "Ana", authorUid: "ana", likedBy: [] });
        const props = { viewerUid: "viewer", onUpdated: vi.fn(), onRequireSignIn: vi.fn() };
        vi.mocked(setReaction).mockReturnValue(new Promise(() => {}));
        const { rerender } = render(<PostCard post={post} {...props} />);
        await userEvent.setup().click(screen.getByRole("button", { name: /^Like/ }));
        // Pusher echo of our own like plus someone else's, before the HTTP response.
        rerender(<PostCard post={{ ...post, likedBy: ["viewer", "y"], rev: 2 }} {...props} />);
        expect(screen.getByRole("button", { name: "Like Ana's evidence, 2 likes" })).toHaveAttribute("aria-pressed", "true");
    });

    it("each accessible name starts with the button's visible text (WCAG 2.5.3 label in name)", () => {
        card({ likedBy: ["a"] });
        for (const button of screen.getAllByRole("button")) {
            const visible = (button.textContent ?? "").replace(/[^A-Za-z ]/g, "").trim();
            expect(visible.length).toBeGreaterThan(0);
            expect(button).toHaveAccessibleName(expect.stringMatching(new RegExp(`^${visible}`)));
        }
    });

    it("Share copies the permalink and reports it as status text; its name never changes", async () => {
        const { post, user } = card();
        const writeText = vi.spyOn(navigator.clipboard, "writeText");
        const share = screen.getByRole("button", { name: "Share Ana's evidence" });
        await user.click(share);
        expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/#post-${post._id}`);
        expect(screen.getByRole("status")).toHaveTextContent("Link shared.");
        expect(share).toHaveAccessibleName("Share Ana's evidence");
        expect(share).not.toHaveAttribute("aria-pressed");
    });
});
