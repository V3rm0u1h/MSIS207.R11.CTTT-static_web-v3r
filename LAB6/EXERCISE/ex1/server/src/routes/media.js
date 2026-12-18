import { Router } from "express";
import { HttpError, parseOrThrow } from "../lib/validation.js";
import { SIGNED_URL_TTL_SECONDS, SignRequestSchema, newMediaKey } from "../lib/mediaPolicy.js";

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
    return router;
}
