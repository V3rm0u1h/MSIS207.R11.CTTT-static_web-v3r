import { fileTypeFromBuffer } from "file-type";
import { MEDIA_TYPES } from "./mediaPolicy.js";

/** Bytes needed to sniff JPEG/PNG/WebP signatures (file-type reads at most this). */
export const SNIFF_BYTES = 64;

/**
 * Detects the real image type from the file's leading bytes (magic numbers),
 * ignoring the client-declared MIME type and file name. Returns the MIME type
 * when it is an accepted image, else null.
 */
export async function sniffImageType(head) {
    if (!(head instanceof Uint8Array) || head.length === 0) return null;
    const detected = await fileTypeFromBuffer(head);
    return detected && MEDIA_TYPES[detected.mime] ? detected.mime : null;
}
