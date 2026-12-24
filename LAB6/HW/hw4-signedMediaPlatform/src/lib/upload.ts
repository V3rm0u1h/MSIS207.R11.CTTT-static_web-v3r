import { z } from "zod";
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

/** The part of Cloudinary's upload response the client relies on. */
export const UploadResultSchema = z.object({
    public_id: z.string(),
    secure_url: z.url({ protocol: /^https?$/ }),
    format: z.enum(["jpg", "png", "webp"]),
    bytes: z.number().int().positive(),
    width: z.number().int().positive(),
    height: z.number().int().positive()
});
export type UploadResult = z.infer<typeof UploadResultSchema>;

const ErrorSchema = z.object({ error: z.object({ message: z.string() }) });

/** The multipart fields Cloudinary needs: exactly the signed parameters plus api_key and signature. */
export function formFields(signed: SignedUpload): Record<string, string> {
    return {
        api_key: signed.apiKey,
        timestamp: String(signed.timestamp),
        signature: signed.signature,
        folder: signed.folder,
        public_id: signed.publicId,
        allowed_formats: signed.allowedFormats,
        overwrite: String(signed.overwrite)
    };
}

/**
 * Uploads the file straight to Cloudinary as native browser FormData (the
 * signed parameters plus `file`), with XMLHttpRequest because fetch() has no
 * upload-progress events. The browser writes the multipart boundary itself;
 * no Content-Type header is set by hand.
 */
export function uploadWithProgress(signed: SignedUpload, file: File, { onProgress, signal }: UploadOptions = {}): Promise<UploadResult> {
    return new Promise<UploadResult>((resolve, reject) => {
        if (signal?.aborted) return reject(new UploadAbortedError());
        const form = new FormData();
        for (const [name, value] of Object.entries(formFields(signed))) form.append(name, value);
        form.append("file", file, file.name);

        const xhr = new XMLHttpRequest();
        const onAbort = () => xhr.abort();
        signal?.addEventListener("abort", onAbort, { once: true });
        const done = () => signal?.removeEventListener("abort", onAbort);

        xhr.open("POST", signed.uploadUrl);
        xhr.responseType = "text";
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(1, event.loaded / event.total));
        };
        xhr.onload = () => {
            done();
            let body: unknown = null;
            try {
                body = JSON.parse(xhr.responseText);
            } catch {
                /* non-JSON error page */
            }
            if (xhr.status >= 200 && xhr.status < 300) {
                const parsed = UploadResultSchema.safeParse(body);
                if (!parsed.success || parsed.data.public_id !== signed.assetId) {
                    return reject(new Error("Unexpected upload response"));
                }
                onProgress?.(1);
                return resolve(parsed.data);
            }
            const err = ErrorSchema.safeParse(body);
            return reject(new Error(err.success ? err.data.error.message : `Upload failed (${xhr.status})`));
        };
        xhr.onerror = () => {
            done();
            reject(new Error("Network error during upload"));
        };
        xhr.onabort = () => {
            done();
            reject(new UploadAbortedError());
        };
        xhr.send(form);
    });
}
