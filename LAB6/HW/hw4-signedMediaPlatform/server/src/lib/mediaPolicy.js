import { randomUUID } from "node:crypto";
import { z } from "zod";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
/** Accepted images: MIME type → Cloudinary format name. */
export const MEDIA_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const ALLOWED_FORMATS = Object.values(MEDIA_TYPES);

export const SignRequestSchema = z.strictObject({
    contentType: z.enum(Object.keys(MEDIA_TYPES), { error: "Only image/jpeg, image/png or image/webp" }),
    size: z
        .number({ error: "size must be a number of bytes" })
        .int()
        .min(1, { error: "File is empty" })
        .max(MAX_MEDIA_BYTES, { error: "File must be 5 MB or smaller" })
});

const UID = /^[A-Za-z0-9_-]{1,128}$/;

/** HW4 contract: every evidence upload lands in this Cloudinary folder. */
export const EVIDENCE_FOLDER = "evidence-feed";

/**
 * Server-chosen Cloudinary public_id (relative to EVIDENCE_FOLDER), namespaced
 * by the uploader's uid. Signing it makes each signature good for one asset.
 */
export function newPublicId(uid) {
    if (!UID.test(uid)) throw new TypeError("uid is not id-safe");
    return `${uid}/${randomUUID()}`;
}

/** The stored asset id: folder + public_id (Cloudinary fixed-folder mode). */
export const assetIdOf = (publicId) => `${EVIDENCE_FOLDER}/${publicId}`;

/** True when `assetId` is one this server could have issued to `uid`. */
export function isOwnPublicId(uid, assetId) {
    return (
        typeof assetId === "string" &&
        assetId.startsWith(`${EVIDENCE_FOLDER}/${uid}/`) &&
        /^evidence-feed\/[A-Za-z0-9_-]{1,128}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(assetId)
    );
}
