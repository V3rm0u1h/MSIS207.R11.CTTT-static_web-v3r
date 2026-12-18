import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const ALLOWED_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Stores an uploaded image buffer under a server-generated name (never the client's filename). */
export async function saveMedia(dir, file) {
    const ext = ALLOWED_MIME[file.mimetype];
    if (!ext) throw new TypeError(`Unsupported media type ${file.mimetype}`);
    await mkdir(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    await writeFile(join(dir, name), file.buffer, { flag: "wx" });
    return name;
}

/** Best-effort removal of a stored file whose post could not be saved. */
export async function removeMedia(dir, name) {
    await rm(join(dir, name), { force: true });
}
