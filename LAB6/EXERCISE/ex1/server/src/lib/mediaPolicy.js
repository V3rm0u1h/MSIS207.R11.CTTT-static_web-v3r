import { randomUUID } from "node:crypto";
import { z } from "zod";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
/** Slide 1.2: presigned URLs live at most 300 s. */
export const SIGNED_URL_TTL_SECONDS = 300;
export const MEDIA_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export const SignRequestSchema = z.strictObject({
    contentType: z.enum(Object.keys(MEDIA_TYPES), { error: "Only image/jpeg, image/png or image/webp" }),
    size: z
        .number({ error: "size must be a number of bytes" })
        .int()
        .min(1, { error: "File is empty" })
        .max(MAX_MEDIA_BYTES, { error: "File must be 5 MB or smaller" })
});

/** Server-chosen object key, namespaced by the uploader's uid. */
export function newMediaKey(uid, contentType) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new TypeError("uid is not key-safe");
    return `uploads/${uid}/${randomUUID()}.${MEDIA_TYPES[contentType]}`;
}

/** True when `key` is a key this server could have issued to `uid`. */
export function isOwnMediaKey(uid, key) {
    return (
        typeof key === "string" &&
        key.startsWith(`uploads/${uid}/`) &&
        /^uploads\/[A-Za-z0-9_-]{1,128}\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/.test(key)
    );
}
