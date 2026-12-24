import { Router } from "express";
import { HttpError, parseOrThrow } from "../lib/validation.js";
import { ALLOWED_FORMATS, SignRequestSchema, newPublicId } from "../lib/mediaPolicy.js";
import { SIGNED_UPLOAD_TTL_S } from "../config/cloudinary.js";

/**
 * POST /api/v2/media/sign — Cloudinary signed parameters for one direct
 * browser upload. The client sends only metadata; no file bytes reach Express.
 */
export function mediaRouter({ authenticate, media }) {
    const router = Router();
    router.post("/sign", authenticate, async (req, res) => {
        if (!media) throw new HttpError(503, "Media storage is not configured");
        parseOrThrow(SignRequestSchema, req.body ?? {});
        const publicId = newPublicId(req.user.uid);
        const signed = media.signUpload({ publicId, allowedFormats: ALLOWED_FORMATS });
        res.set("Cache-Control", "no-store");
        res.status(201).json({ provider: "cloudinary", method: "POST", publicId, expiresIn: SIGNED_UPLOAD_TTL_S, ...signed });
    });
    return router;
}
