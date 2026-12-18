import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UploadAbortedError, uploadWithProgress } from "./upload";
import { SIGNED, pngFile } from "../test/signed";

/** Minimal XMLHttpRequest double that records the request and lets tests drive events. */
class FakeXHR {
    static last: FakeXHR | null = null;
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: unknown = null;
    status = 0;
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
    finish(status: number) {
        this.status = status;
        this.onload?.();
    }
}

beforeEach(() => {
    FakeXHR.last = null;
    vi.stubGlobal("XMLHttpRequest", FakeXHR);
});
afterEach(() => vi.unstubAllGlobals());

describe("uploadWithProgress (XHR PUT to the presigned URL)", () => {
    it("PUTs the File with only the signed Content-Type and reports progress", async () => {
        const file = pngFile(1000);
        const progress: number[] = [];
        const promise = uploadWithProgress(SIGNED, file, { onProgress: (f) => progress.push(f) });
        const xhr = FakeXHR.last!;
        expect(xhr.method).toBe("PUT");
        expect(xhr.url).toBe(SIGNED.uploadUrl);
        expect(xhr.headers).toEqual({ "Content-Type": "image/png" });
        expect(xhr.body).toBe(file);
        xhr.progress(250, 1000);
        xhr.progress(1000, 1000);
        xhr.finish(200);
        await expect(promise).resolves.toBeUndefined();
        expect(progress).toEqual([0.25, 1, 1]);
    });

    it("rejects when storage refuses (e.g. expired or tampered signature)", async () => {
        const promise = uploadWithProgress(SIGNED, pngFile());
        FakeXHR.last!.finish(403);
        await expect(promise).rejects.toThrow("Storage rejected the upload (403)");
    });

    it("aborts the request through an AbortSignal", async () => {
        const controller = new AbortController();
        const promise = uploadWithProgress(SIGNED, pngFile(), { signal: controller.signal });
        controller.abort();
        await expect(promise).rejects.toBeInstanceOf(UploadAbortedError);
        expect(FakeXHR.last!.aborted).toBe(true);
    });

    it("does not start when already aborted, or when the file type differs from the signed one", async () => {
        const controller = new AbortController();
        controller.abort();
        await expect(uploadWithProgress(SIGNED, pngFile(), { signal: controller.signal })).rejects.toBeInstanceOf(UploadAbortedError);
        const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff])], "a.jpg", { type: "image/jpeg" });
        await expect(uploadWithProgress(SIGNED, jpeg)).rejects.toBeInstanceOf(TypeError);
        expect(FakeXHR.last).toBeNull();
    });

    it("rejects on network errors", async () => {
        const promise = uploadWithProgress(SIGNED, pngFile());
        FakeXHR.last!.onerror?.();
        await expect(promise).rejects.toThrow("Network error during upload");
    });
});
