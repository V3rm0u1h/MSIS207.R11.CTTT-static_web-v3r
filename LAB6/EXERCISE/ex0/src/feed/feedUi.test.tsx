import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<typeof import("../lib/api")>()), createPost: vi.fn() }));
vi.mock("../lib/firebase", () => ({ getIdToken: vi.fn(async () => "t") }));

import { createPost } from "../lib/api";
import { EvidenceUploadForm } from "./EvidenceUploadForm";
import { PostStream } from "./PostStream";

afterEach(() => vi.restoreAllMocks());

describe("EvidenceUploadForm", () => {
    it("submits the form's own FormData and resets after success", async () => {
        const post = makePost();
        vi.mocked(createPost).mockResolvedValue(post);
        const onPosted = vi.fn();
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={onPosted} />);
        await user.type(screen.getByLabelText("Caption"), "Second notice names HIMASS and TANVUU");
        await user.type(screen.getByLabelText("Source link (optional)"), "https://www.invenglobal.com/datalab/articles/26248");
        const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "frame.png", { type: "image/png" });
        await user.upload(screen.getByLabelText(/^Image/), file);
        await user.click(screen.getByRole("button", { name: "Post evidence" }));

        const sent = vi.mocked(createPost).mock.calls[0]![0];
        expect(sent).toBeInstanceOf(FormData);
        expect(sent.get("caption")).toBe("Second notice names HIMASS and TANVUU");
        expect(sent.get("sourceUrl")).toBe("https://www.invenglobal.com/datalab/articles/26248");
        expect((sent.get("media") as File).name).toBe("frame.png");
        expect(onPosted).toHaveBeenCalledWith(post);
        expect(screen.getByLabelText("Caption")).toHaveValue("");
        expect(screen.getByRole("status")).toHaveTextContent("Evidence posted.");
    });

    it("omits an empty file and empty source instead of sending blank parts", async () => {
        vi.mocked(createPost).mockResolvedValue(makePost());
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), "Text only");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        const sent = vi.mocked(createPost).mock.calls[0]![0];
        expect(sent.has("media")).toBe(false);
        expect(sent.has("sourceUrl")).toBe(false);
    });

    it("blocks an oversized image client-side", async () => {
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), "Big");
        const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
        await user.upload(screen.getByLabelText(/^Image/), big);
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(createPost).not.toHaveBeenCalled();
        expect(screen.getByRole("alert")).toHaveTextContent("Image must be 2 MB or smaller.");
    });
});

describe("PostStream", () => {
    it("renders posts in data order with stable keys and no React warnings", () => {
        const errors = vi.spyOn(console, "error").mockImplementation(() => {});
        const posts = [makePost(), makePost(), makePost()].reverse();
        render(<PostStream posts={posts} status="ready" />);
        const items = within(screen.getByRole("list", { name: "Evidence posts" })).getAllByRole("article");
        expect(items.map((a) => a.querySelector("p.caption")?.textContent)).toEqual(posts.map((p) => p.caption));
        expect(errors).not.toHaveBeenCalled();
    });

    it("renders hostile captions as text (XSS-safe)", () => {
        const post = makePost({ caption: '<img src=x onerror="alert(1)">' });
        const { container } = render(<PostStream posts={[post]} status="ready" />);
        expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
        expect(container.querySelector("img")).toBeNull();
    });

    it("post options are real buttons with an accessible name", async () => {
        const user = userEvent.setup(); // installs its own clipboard stub; spy after
        const writeText = vi.spyOn(navigator.clipboard, "writeText");
        const post = makePost({ sourceUrl: "https://sports.khan.co.kr/en/article/202609241017007" });
        render(<PostStream posts={[post]} status="ready" />);
        const option = screen.getByRole("button", { name: "Copy source link for Ana's post" });
        expect(option.tagName).toBe("BUTTON");
        await user.click(option);
        expect(writeText).toHaveBeenCalledWith(post.sourceUrl);
        expect(option).toHaveTextContent("Link copied");
    });

    it("announces loading and errors", () => {
        const { rerender } = render(<PostStream posts={[]} status="loading" />);
        expect(screen.getByRole("status")).toHaveTextContent("Loading evidence");
        rerender(<PostStream posts={[]} status="error" />);
        expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
    });
});
