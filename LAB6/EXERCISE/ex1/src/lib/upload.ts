import type { SignedUpload } from "./api";

export class UploadAbortedError extends Error {
    constructor() {
        super("Upload cancelled");
        this.name = "UploadAbortedError";
    }
}

export interface UploadOptions {
    /** Called with 0..1 as bytes are sent. */
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
}

/**
 * PUTs the file straight to the presigned storage URL with XMLHttpRequest,
 * because fetch() has no upload-progress events. Sends exactly the signed
 * Content-Type; the browser sets Content-Length from the Blob, which is also
 * signed, so storage rejects any other file size.
 */
export function uploadWithProgress(signed: SignedUpload, file: File, { onProgress, signal }: UploadOptions = {}): Promise<void> {
    if (file.type !== signed.headers["Content-Type"]) {
        return Promise.reject(new TypeError(`File type ${file.type || "unknown"} does not match the signed ${signed.headers["Content-Type"]}`));
    }
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) return reject(new UploadAbortedError());
        const xhr = new XMLHttpRequest();
        const onAbort = () => xhr.abort();
        signal?.addEventListener("abort", onAbort, { once: true });
        const done = () => signal?.removeEventListener("abort", onAbort);

        xhr.open(signed.method, signed.uploadUrl);
        xhr.setRequestHeader("Content-Type", signed.headers["Content-Type"]);
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(1, event.loaded / event.total));
        };
        xhr.onload = () => {
            done();
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress?.(1);
                resolve();
            } else {
                reject(new Error(`Storage rejected the upload (${xhr.status})`));
            }
        };
        xhr.onerror = () => {
            done();
            reject(new Error("Network error during upload"));
        };
        xhr.onabort = () => {
            done();
            reject(new UploadAbortedError());
        };
        xhr.send(file);
    });
}
