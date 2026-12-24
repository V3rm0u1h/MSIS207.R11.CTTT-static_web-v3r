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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function formProps() {
    return { authorName: "Ana", onPending: vi.fn(), onPosted: vi.fn(), onRollback: vi.fn() };
}

describe("EvidenceUploadForm (image already in storage → JSON post)", () => {
    it("posts JSON with the uploaded public_id after ImageUpload finishes, then resets", async () => {
        const post = makePost();
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadWithProgress).mockResolvedValue(RESULT);
        vi.mocked(createPost).mockResolvedValue(post);
        const props = formProps();
        const user = userEvent.setup();
        render(<EvidenceUploadForm {...props} />);
        await user.type(screen.getByLabelText("Caption"), "Second notice names HIMASS and TANVUU");
        await user.type(screen.getByLabelText("Source link (optional)"), "https://www.invenglobal.com/datalab/articles/26248");
        await user.upload(screen.getByLabelText(/^Choose image/), pngFile());
        expect(await screen.findByText("Image uploaded.")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Post evidence" }));

        expect(createPost).toHaveBeenCalledWith({
            caption: "Second notice names HIMASS and TANVUU",
            sourceUrl: "https://www.invenglobal.com/datalab/articles/26248",
            mediaPublicId: SIGNED.publicId,
            clientId: expect.stringMatching(UUID)
        });
        const sent = vi.mocked(createPost).mock.calls[0]![0];
        // Optimistic card first, with the uploaded image, under the same clientId.
        expect(props.onPending).toHaveBeenCalledWith({
            clientId: sent.clientId,
            authorName: "Ana",
            caption: "Second notice names HIMASS and TANVUU",
            sourceUrl: "https://www.invenglobal.com/datalab/articles/26248",
            mediaUrl: RESULT.secure_url
        });
        expect(props.onPending.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(createPost).mock.invocationCallOrder[0]!);
        expect(props.onPosted).toHaveBeenCalledWith(post);
        expect(props.onRollback).not.toHaveBeenCalled();
        expect(screen.getByLabelText("Caption")).toHaveValue("");
        expect(screen.queryByRole("img")).toBeNull(); // ImageUpload remounted
        expect(screen.getByText("Evidence posted.")).toBeInTheDocument();
    });

    it("disables submit while the image is uploading", async () => {
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadWithProgress).mockReturnValue(new Promise(() => {}));
        const user = userEvent.setup();
        render(<EvidenceUploadForm {...formProps()} />);
        await user.upload(screen.getByLabelText(/^Choose image/), pngFile());
        expect(await screen.findByRole("button", { name: "Waiting for upload…" })).toBeDisabled();
    });

    it("text-only posts skip signing and storage", async () => {
        vi.mocked(createPost).mockResolvedValue(makePost());
        const user = userEvent.setup();
        render(<EvidenceUploadForm {...formProps()} />);
        await user.type(screen.getByLabelText("Caption"), "Text only");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(signUpload).not.toHaveBeenCalled();
        expect(createPost).toHaveBeenCalledWith({ caption: "Text only", clientId: expect.stringMatching(UUID) });
    });

    it("validates with Zod before any request: linked field errors, focus moves to the first invalid field", async () => {
        const props = formProps();
        const user = userEvent.setup();
        render(<EvidenceUploadForm {...props} />);
        await user.type(screen.getByLabelText("Caption"), "   ");
        await user.type(screen.getByLabelText("Source link (optional)"), "javascript:alert(1)");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        const caption = screen.getByLabelText("Caption");
        expect(caption).toHaveAttribute("aria-invalid", "true");
        expect(caption).toHaveAccessibleDescription("Write a caption");
        expect(screen.getByLabelText("Source link (optional)")).toHaveAccessibleDescription("Enter an http(s) link");
        expect(caption).toHaveFocus();
        expect(createPost).not.toHaveBeenCalled();
        expect(props.onPending).not.toHaveBeenCalled();
    });

    it("rolls the optimistic card back on failure, keeps the input, and retries with the same clientId", async () => {
        vi.mocked(createPost).mockRejectedValueOnce(new ApiError(400, "Validation failed", { caption: "Caption is required" }));
        const props = formProps();
        const user = userEvent.setup();
        render(<EvidenceUploadForm {...props} />);
        await user.type(screen.getByLabelText("Caption"), "Lost response");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(await screen.findByText("Caption is required")).toBeInTheDocument();
        const firstId = vi.mocked(createPost).mock.calls[0]![0].clientId;
        expect(props.onRollback).toHaveBeenCalledWith(firstId);
        expect(screen.getByLabelText("Caption")).toHaveValue("Lost response");

        vi.mocked(createPost).mockResolvedValueOnce(makePost({ clientId: firstId }));
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        expect(await screen.findByText("Evidence posted.")).toBeInTheDocument();
        expect(vi.mocked(createPost).mock.calls[1]![0].clientId).toBe(firstId);

        // After success the next post gets a fresh key.
        vi.mocked(createPost).mockResolvedValueOnce(makePost());
        await user.type(screen.getByLabelText("Caption"), "Next");
        await user.click(screen.getByRole("button", { name: "Post evidence" }));
        await vi.waitFor(() => expect(createPost).toHaveBeenCalledTimes(3));
        expect(vi.mocked(createPost).mock.calls[2]![0].clientId).not.toBe(firstId);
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

    it("shows pending posts first, marked busy, without reaction buttons", () => {
        const pending = { clientId: "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d", authorName: "Ana", caption: "Not yet saved", sourceUrl: null, mediaUrl: null };
        render(<PostStream {...streamProps} posts={[makePost()]} pending={[pending]} status="ready" />);
        const [first, second] = within(screen.getByRole("list", { name: "Evidence posts" })).getAllByRole("article");
        expect(first).toHaveAttribute("aria-busy", "true");
        expect(first).toHaveAccessibleName("Ana");
        expect(within(first!).getByText("Posting…")).toBeInTheDocument();
        expect(within(first!).queryByRole("button")).toBeNull();
        expect(second).not.toHaveAttribute("aria-busy");
    });

    it("announces loading and errors", () => {
        const { rerender } = render(<PostStream {...streamProps} posts={[]} status="loading" />);
        expect(screen.getByRole("status")).toHaveTextContent("Loading evidence");
        rerender(<PostStream {...streamProps} posts={[]} status="error" />);
        expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
    });
});
