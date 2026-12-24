import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("../lib/api", async (orig) => ({
    ...(await orig<typeof import("../lib/api")>()),
    createPost: vi.fn(),
    signUpload: vi.fn()
}));
vi.mock("../lib/upload", async (orig) => ({ ...(await orig<typeof import("../lib/upload")>()), uploadWithProgress: vi.fn() }));
vi.mock("../lib/firebase", () => ({ getIdToken: vi.fn(async () => "t") }));

import { ApiError, createPost, signUpload } from "../lib/api";
import { uploadWithProgress } from "../lib/upload";
import { RESULT, SIGNED, pngFile } from "../test/signed";
import { EvidenceUploadForm } from "./EvidenceUploadForm";
import { PostStream } from "./PostStream";

afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(createPost).mockReset();
    vi.mocked(signUpload).mockReset();
    vi.mocked(uploadWithProgress).mockReset();
});

describe("EvidenceUploadForm (image already in storage → JSON post)", () => {
    it("posts JSON with the uploaded public_id after ImageUpload finishes, then resets", async () => {
        const post = makePost();
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadWithProgress).mockResolvedValue(RESULT);
        vi.mocked(createPost).mockResolvedValue(post);
        const onPosted = vi.fn();
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={onPosted} />);
        await user.type(screen.getByLabelText("Caption"), "Second notice names HIMASS and TANVUU");
        await user.type(screen.getByLabelText("Source link (optional)"), "https://www.invenglobal.com/datalab/articles/26248");
        await user.upload(screen.getByLabelText(/^Choose image/), pngFile());
        expect(await screen.findByText("Image uploaded.")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Post evidence" }));

        expect(createPost).toHaveBeenCalledWith({
            caption: "Second notice names HIMASS and TANVUU",
            sourceUrl: "https://www.invenglobal.com/datalab/articles/26248",
            mediaPublicId: SIGNED.publicId
        });
        expect(onPosted).toHaveBeenCalledWith(post);
        expect(screen.getByLabelText("Caption")).toHaveValue("");
        expect(screen.queryByRole("img")).toBeNull(); // ImageUpload remounted
        expect(screen.getByText("Evidence posted.")).toBeInTheDocument();
    });

    it("disables submit while the image is uploading", async () => {
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadWithProgress).mockReturnValue(new Promise(() => {}));
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.upload(screen.getByLabelText(/^Choose image/), pngFile());
        expect(await screen.findByRole("button", { name: "Waiting for upload…" })).toBeDisabled();
    });

    it("text-only posts skip signing and storage", async () => {
        vi.mocked(createPost).mockResolvedValue(makePost());
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), "Text only");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(signUpload).not.toHaveBeenCalled();
        expect(createPost).toHaveBeenCalledWith({ caption: "Text only" });
    });

    it("shows server validation errors", async () => {
        vi.mocked(createPost).mockRejectedValue(new ApiError(400, "Validation failed", { caption: "Caption is required" }));
        const user = userEvent.setup();
        render(<EvidenceUploadForm onPosted={vi.fn()} />);
        await user.type(screen.getByLabelText("Caption"), " ");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(await screen.findByText("Caption is required")).toBeInTheDocument();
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
