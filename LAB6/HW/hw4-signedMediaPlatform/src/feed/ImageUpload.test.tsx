import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RESULT, SIGNED, pngFile } from "../test/signed";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<typeof import("../lib/api")>()), signUpload: vi.fn() }));
vi.mock("../lib/upload", async (orig) => ({ ...(await orig<typeof import("../lib/upload")>()), uploadWithProgress: vi.fn() }));
vi.mock("../lib/firebase", () => ({ getIdToken: vi.fn(async () => "t") }));

import { ApiError, signUpload } from "../lib/api";
import { UploadAbortedError, uploadWithProgress, type UploadOptions } from "../lib/upload";
import { ImageUpload } from "./ImageUpload";

afterEach(() => {
    vi.mocked(signUpload).mockReset();
    vi.mocked(uploadWithProgress).mockReset();
});

/** Holds the upload open so a test can drive progress and finish it. */
function controllableUpload() {
    let options: UploadOptions = {};
    let finish: () => void = () => {};
    vi.mocked(uploadWithProgress).mockImplementation((_s, _f, opts = {}) => {
        options = opts;
        return new Promise((resolve, reject) => {
            finish = () => resolve(RESULT);
            opts.signal?.addEventListener("abort", () => reject(new UploadAbortedError()));
        });
    });
    return {
        progress: (f: number) => act(() => options.onProgress?.(f)),
        finish: async () => {
            await act(async () => finish());
        }
    };
}

function setup() {
    const onChange = vi.fn();
    const onBusyChange = vi.fn();
    render(<ImageUpload onChange={onChange} onBusyChange={onBusyChange} />);
    return { onChange, onBusyChange, user: userEvent.setup(), input: screen.getByLabelText(/^Choose image/) };
}

describe("ImageUpload", () => {
    it("signs, streams with a progress bar, announces in 25% steps, then reports the key", async () => {
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        const upload = controllableUpload();
        const { onChange, onBusyChange, user, input } = setup();
        const file = pngFile(2048);
        await user.upload(input, file);

        expect(signUpload).toHaveBeenCalledWith(file);
        expect(onBusyChange).toHaveBeenLastCalledWith(true);
        expect(screen.getByRole("img", { name: "Preview of frame.png" })).toHaveAttribute("src", expect.stringMatching(/^blob:/));
        const bar = screen.getByRole("progressbar", { name: "Uploading image" });
        upload.progress(0.1);
        expect(bar).toHaveAttribute("value", "10");
        expect(screen.getByRole("status")).toHaveTextContent("Preparing upload…");
        upload.progress(0.3);
        expect(screen.getByRole("status")).toHaveTextContent("Uploading image, 25%");
        upload.progress(0.31);
        upload.progress(0.6);
        expect(bar).toHaveAttribute("value", "60");
        expect(bar).toHaveAttribute("aria-valuetext", "60%");
        expect(screen.getByRole("status")).toHaveTextContent("Uploading image, 50%");
        expect(screen.getByRole("button", { name: "Cancel upload" })).toBeInTheDocument();

        await upload.finish();
        expect(onChange).toHaveBeenLastCalledWith({ publicId: RESULT.public_id, url: RESULT.secure_url, width: 1, height: 1 });
        expect(onBusyChange).toHaveBeenLastCalledWith(false);
        expect(screen.getByRole("progressbar", { name: "Upload complete" })).toHaveAttribute("value", "60");
        expect(screen.getByRole("status")).toHaveTextContent("Image uploaded.");
        expect(screen.getByRole("button", { name: "Remove image" })).toBeInTheDocument();
    });

    it("Cancel aborts the XHR, clears the selection and reports no image", async () => {
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        const upload = controllableUpload();
        const { onChange, onBusyChange, user, input } = setup();
        await user.upload(input, pngFile());
        upload.progress(0.4);
        await user.click(screen.getByRole("button", { name: "Cancel upload" }));
        const signal = vi.mocked(uploadWithProgress).mock.calls[0]![2]!.signal!;
        expect(signal.aborted).toBe(true);
        expect(onChange).toHaveBeenLastCalledWith(null);
        expect(onBusyChange).toHaveBeenLastCalledWith(false);
        expect(screen.queryByRole("progressbar")).toBeNull();
        expect(screen.queryByRole("img")).toBeNull();
        expect(screen.getByRole("status")).toHaveTextContent("Upload cancelled.");
        expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    });

    it("rejects bad types and oversized files before asking for a signature", async () => {
        const { user, input } = setup();
        const gif = new File([new Uint8Array([0x47, 0x49, 0x46])], "a.gif", { type: "image/gif" });
        await userEvent.setup({ applyAccept: false }).upload(input, gif);
        expect(screen.getByRole("alert")).toHaveTextContent("Choose a JPEG, PNG or WebP image.");
        await user.upload(input, pngFile(5 * 1024 * 1024 + 1, "big.png"));
        expect(screen.getByRole("alert")).toHaveTextContent("Image must be 5 MB or smaller.");
        expect(input).toHaveAccessibleDescription("Image must be 5 MB or smaller.");
        expect(signUpload).not.toHaveBeenCalled();
    });

    it("shows the API's validation message when signing is refused", async () => {
        vi.mocked(signUpload).mockRejectedValue(new ApiError(400, "Validation failed", { size: "File must be 5 MB or smaller" }));
        const { onChange, onBusyChange, user, input } = setup();
        await user.upload(input, pngFile());
        expect(await screen.findByText("File must be 5 MB or smaller")).toBeInTheDocument();
        expect(uploadWithProgress).not.toHaveBeenCalled();
        expect(onChange).toHaveBeenLastCalledWith(null);
        expect(onBusyChange).toHaveBeenLastCalledWith(false);
    });

    it("shows Cloudinary's refusal reason", async () => {
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        vi.mocked(uploadWithProgress).mockRejectedValue(new Error("Image format gif not allowed"));
        const { user, input } = setup();
        await user.upload(input, pngFile());
        expect(await screen.findByRole("alert")).toHaveTextContent("The image was refused: Image format gif not allowed.");
    });

    it("revokes the preview URL when the image is removed", async () => {
        const revoke = vi.spyOn(URL, "revokeObjectURL");
        vi.mocked(signUpload).mockResolvedValue(SIGNED);
        const upload = controllableUpload();
        const { user, input } = setup();
        await user.upload(input, pngFile());
        const src = screen.getByRole("img").getAttribute("src");
        await upload.finish();
        await user.click(screen.getByRole("button", { name: "Remove image" }));
        expect(revoke).toHaveBeenCalledWith(src);
        revoke.mockRestore();
    });
});
