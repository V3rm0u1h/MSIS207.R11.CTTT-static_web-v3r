import { Router } from "express";
import multer from "multer";
import { HttpError, parseOrThrow } from "../lib/validation.js";
import { MAX_MEDIA_BYTES, SIGNED_URL_TTL_SECONDS, SignRequestSchema, newMediaKey } from "../lib/mediaPolicy.js";
import { sniffImageType } from "../lib/magicBytes.js";

/**
 * multer 2.5 (>= 2.3.0, slide 1.2): memory storage with hard limits so a
 * request can never buffer more than one 5 MB file. The declared MIME type is
 * not trusted; the route sniffs magic bytes.
 */
export const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_MEDIA_BYTES, files: 1, fields: 0, parts: 1, headerPairs: 50 }
});

/**
 * Step 1 of the direct-upload flow (slide 1.1): the client sends only file
 * metadata; the server answers with a short-lived URL to PUT the bytes to
 * object storage directly. No file bytes pass through Express.
 */
export function mediaRouter({ authenticate, storage }) {
    const router = Router();
    router.post("/sign", authenticate, async (req, res) => {
        if (!storage) throw new HttpError(503, "Media storage is not configured");
        const { contentType, size } = parseOrThrow(SignRequestSchema, req.body ?? {});
        const key = newMediaKey(req.user.uid, contentType);
        const uploadUrl = await storage.signPut({ key, contentType, size, expiresIn: SIGNED_URL_TTL_SECONDS });
        res.set("Cache-Control", "no-store");
        res.status(201).json({
            uploadUrl,
            method: "PUT",
            headers: { "Content-Type": contentType },
            key,
            publicUrl: storage.publicUrl(key),
            expiresIn: SIGNED_URL_TTL_SECONDS
        });
    });
    /**
     * Fallback for clients that cannot PUT cross-origin to storage: the file
     * goes through Express once, is validated by its real bytes, and is then
     * written to the same bucket under a server-chosen key.
     */
    router.post("/upload", authenticate, upload.single("media"), async (req, res) => {
        if (!storage) throw new HttpError(503, "Media storage is not configured");
        if (!req.file) throw new HttpError(400, "Validation failed", { media: "Attach one image in the 'media' field" });
        const sniffed = await sniffImageType(req.file.buffer);
        if (!sniffed) throw new HttpError(415, "The file is not a valid JPEG, PNG or WebP image");
        const key = newMediaKey(req.user.uid, sniffed);
        await storage.put(key, req.file.buffer, sniffed);
        res.status(201).json({ key, publicUrl: storage.publicUrl(key), contentType: sniffed });
    });

    return router;
}
