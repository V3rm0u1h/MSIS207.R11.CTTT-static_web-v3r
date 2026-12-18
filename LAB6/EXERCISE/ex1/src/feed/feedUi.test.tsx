import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("../lib/api", async (orig) => ({
    ...(await orig<typeof import("../lib/api")>()),
    createPost: vi.fn(),
    signUpload: vi.fn(),
    uploadToStorage: vi.fn()
}));
vi.mock("../lib/firebase", () => ({ getIdToken: vi.fn(async () => "t") }));

import { createPost, signUpload, uploadToStorage } from "../lib/api";
import { EvidenceUploadForm } from "./EvidenceUploadForm";
import { PostStream } from "./PostStream";

afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(createPost).mockReset();
    vi.mocked(signUpload).mockReset();
    vi.mocked(uploadToStorage).mockReset();
});

const SIGNED = {
    uploadUrl: "https://store.example/evidence/uploads/ana/00000000-0000-4000-8000-000000000000.png?X-Amz-Signature=abc",
    method: "PUT" as const,
    headers: { "Content-Type": "image/png" as const },
    key: "uploads/ana/00000000-0000-4000-8000-000000000000.png",
    publicUrl: "https://store.example/evidence/uploads/ana/00000000-0000-4000-8000-000000000000.png",
    expiresIn: 300
};

describe("EvidenceUploadForm (sign → direct PUT → JSON post)", () => {
    it("uploads the image directly, then posts JSON with the issued key, then resets", async () => {
        const post = makePost();
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadToStorage).mockResolvedValue();
        vi.mocked(createPost).mockResolvedValue(post);
        const onPosted = vi.fn();
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={onPosted} />);
        await user.type(screen.getByLabelText("Caption"), "Second notice names HIMASS and TANVUU");
        await user.type(screen.getByLabelText("Source link (optional)"), "https://www.invenglobal.com/datalab/articles/26248");
        const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "frame.png", { type: "image/png" });
        await user.upload(screen.getByLabelText(/^Image/), file);
        await user.click(screen.getByRole("button", { name: "Post evidence" }));

        expect(signUpload).toHaveBeenCalledWith(file);
        expect(uploadToStorage).toHaveBeenCalledWith(SIGNED, file);
        expect(createPost).toHaveBeenCalledWith({
            caption: "Second notice names HIMASS and TANVUU",
            sourceUrl: "https://www.invenglobal.com/datalab/articles/26248",
            mediaKey: SIGNED.key
        });
        const order = [signUpload, uploadToStorage, createPost].map((fn) => vi.mocked(fn).mock.invocationCallOrder[0]!);
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(onPosted).toHaveBeenCalledWith(post);
        expect(screen.getByLabelText("Caption")).toHaveValue("");
        expect(screen.getByRole("status")).toHaveTextContent("Evidence posted.");
    });

    it("text-only posts skip signing and storage", async () => {
        vi.mocked(createPost).mockResolvedValue(makePost());
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), "Text only");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(signUpload).not.toHaveBeenCalled();
        expect(uploadToStorage).not.toHaveBeenCalled();
        expect(createPost).toHaveBeenCalledWith({ caption: "Text only" });
    });

    it("does not create the post when the storage upload fails", async () => {
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadToStorage).mockRejectedValue(new Error("403"));
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), "c");
        await user.upload(screen.getByLabelText(/^Image/), new File([new Uint8Array(4)], "a.png", { type: "image/png" }));
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(createPost).not.toHaveBeenCalled();
        expect(screen.getByRole("alert")).toHaveTextContent("Upload failed. Try again.");
    });

    it("blocks an oversized image client-side before asking for a signature", async () => {
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), "Big");
        const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
        await user.upload(screen.getByLabelText(/^Image/), big);
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(signUpload).not.toHaveBeenCalled();
        expect(screen.getByRole("alert")).toHaveTextContent("Image must be 5 MB or smaller.");
    });
});

const streamProps = { viewerUid: null, onUpdated: vi.fn(), onRequireSignIn: vi.fn() };

describe("PostStream", () => {
    it("renders posts in data order with stable keys and no React warnings", () => {
        const errors = vi.spyOn(console, "error").mockImplementation(() => {});
        const posts = [makePost(), makePost(), makePost()].reverse();
        render(<PostStream {...streamProps} posts={posts} status="ready" />);
        const items = within(screen.getByRole("list", { name: "Evidence posts" })).getAllByRole("article");
        expect(items.map((a) => a.querySelector("p.caption")?.textContent)).toEqual(posts.map((p) => p.caption));
        expect(errors).not.toHaveBeenCalled();
    });

    it("renders hostile captions as text (XSS-safe)", () => {
        const post = makePost({ caption: '<img src=x onerror="alert(1)">' });
        const { container } = render(<PostStream {...streamProps} posts={[post]} status="ready" />);
        expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
        expect(container.querySelector("img")).toBeNull();
    });

    it("announces loading and errors", () => {
        const { rerender } = render(<PostStream {...streamProps} posts={[]} status="loading" />);
        expect(screen.getByRole("status")).toHaveTextContent("Loading evidence");
        rerender(<PostStream {...streamProps} posts={[]} status="error" />);
        expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
    });
});
