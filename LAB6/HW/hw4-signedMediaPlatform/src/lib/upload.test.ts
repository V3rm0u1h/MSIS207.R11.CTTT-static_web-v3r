import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UploadAbortedError, uploadWithProgress } from "./upload";
import { RESULT, SIGNED, pngFile } from "../test/signed";

/** Minimal XMLHttpRequest double that records the request and lets tests drive events. */
class FakeXHR {
    static last: FakeXHR | null = null;
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: unknown = null;
    status = 0;
    responseType = "";
    responseText = "";
    upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    aborted = false;
    constructor() {
        FakeXHR.last = this;
    }
    open(method: string, url: string) {
        this.method = method;
        this.url = url;
    }
    setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
    }
    send(body: unknown) {
        this.body = body;
    }
    abort() {
        this.aborted = true;
        this.onabort?.();
    }
    progress(loaded: number, total: number) {
        this.upload.onprogress?.({ lengthComputable: true, loaded, total });
    }
    finish(status: number, body: unknown) {
        this.status = status;
        this.responseText = typeof body === "string" ? body : JSON.stringify(body);
        this.onload?.();
    }
}

beforeEach(() => {
    FakeXHR.last = null;
    vi.stubGlobal("XMLHttpRequest", FakeXHR);
});
afterEach(() => vi.unstubAllGlobals());

describe("uploadWithProgress (native FormData POST to Cloudinary)", () => {
    it("sends the signed fields plus the file as FormData, with no hand-written Content-Type", async () => {
        const file = pngFile(1000);
        const progress: number[] = [];
        const promise = uploadWithProgress(SIGNED, file, { onProgress: (f) => progress.push(f) });
        const xhr = FakeXHR.last!;
        expect(xhr.method).toBe("POST");
        expect(xhr.url).toBe(SIGNED.uploadUrl);
        expect(xhr.headers).toEqual({});
        expect(xhr.body).toBeInstanceOf(FormData);
        const form = xhr.body as FormData;
        expect(Object.fromEntries([...form.entries()].filter(([k]) => k !== "file"))).toEqual({
            api_key: "public-api-key", timestamp: "1797580000", signature: SIGNED.signature, folder: "evidence-feed",
            public_id: SIGNED.publicId, allowed_formats: "jpg,png,webp", overwrite: "false"
        });
        expect((form.get("file") as File).name).toBe("frame.png");
        expect([...form.keys()]).not.toContain("api_secret");
        xhr.progress(250, 1000);
        xhr.progress(1000, 1000);
        xhr.finish(200, RESULT);
        await expect(promise).resolves.toEqual(RESULT);
        expect(progress).toEqual([0.25, 1, 1]);
    });

    it("surfaces Cloudinary's error message", async () => {
        const promise = uploadWithProgress(SIGNED, pngFile());
        FakeXHR.last!.finish(400, { error: { message: "Image format gif not allowed" } });
        await expect(promise).rejects.toThrow("Image format gif not allowed");
    });

    it("rejects a success body for a different public_id or a malformed one", async () => {
        const a = uploadWithProgress(SIGNED, pngFile());
        FakeXHR.last!.finish(200, { ...RESULT, public_id: "evidence-feed/bob/x" });
        await expect(a).rejects.toThrow("Unexpected upload response");
        const b = uploadWithProgress(SIGNED, pngFile());
        FakeXHR.last!.finish(200, "<html>");
        await expect(b).rejects.toThrow("Unexpected upload response");
    });

    it("aborts through an AbortSignal, and does not start when already aborted", async () => {
        const controller = new AbortController();
        const promise = uploadWithProgress(SIGNED, pngFile(), { signal: controller.signal });
        controller.abort();
        await expect(promise).rejects.toBeInstanceOf(UploadAbortedError);
        expect(FakeXHR.last!.aborted).toBe(true);
        FakeXHR.last = null;
        await expect(uploadWithProgress(SIGNED, pngFile(), { signal: controller.signal })).rejects.toBeInstanceOf(UploadAbortedError);
        expect(FakeXHR.last).toBeNull();
    });

    it("rejects on network errors", async () => {
        const promise = uploadWithProgress(SIGNED, pngFile());
        FakeXHR.last!.onerror?.();
        await expect(promise).rejects.toThrow("Network error during upload");
    });
});
