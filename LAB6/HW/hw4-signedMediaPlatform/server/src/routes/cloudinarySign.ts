// HW4 contract: POST /sign-cloudinary with a token guard and a 1-hour TTL.
// Runs on Node's built-in TypeScript type stripping (Node >= 22.18), so the
// JavaScript server imports it directly; `npm run typecheck` checks it.
import { Router, type Request, type RequestHandler, type Response } from "express";
import { v2 as cloudinary } from "cloudinary";
import { HttpError, parseOrThrow } from "../lib/validation.js";
import { ALLOWED_FORMATS, EVIDENCE_FOLDER, SignRequestSchema, assetIdOf, newPublicId } from "../lib/mediaPolicy.js";

/** Cloudinary accepts a signed upload for one hour after its timestamp. */
export const SIGNATURE_TTL_S = 3600;

export interface CloudinaryCredentials {
    cloudName: string;
    apiKey: string;
    apiSecret: string;
    algorithm: "sha1" | "sha256";
    uploadUrl: string;
}

export interface CloudinarySignDeps {
    verifyFirebaseToken: RequestHandler;
    credentials: CloudinaryCredentials | null;
    now?: () => number;
}

/** The SDK signer also takes the account's signature algorithm (its .d.ts lists only the first two). */
type Signer = (params: Record<string, string | number>, apiSecret: string, algorithm?: "sha1" | "sha256") => string;
const apiSignRequest: Signer = cloudinary.utils.api_sign_request;

/** The uid set by verifyFirebaseToken, checked at runtime rather than asserted. */
function verifiedUid(req: Request): string {
    const user: unknown = Reflect.get(req, "user");
    if (typeof user === "object" && user !== null && "uid" in user && typeof user.uid === "string" && user.uid.length > 0) return user.uid;
    throw new HttpError(401, "Missing verified user");
}

/**
 * Mounted at /api/v2/media. Returns the contract fields (signature, timestamp,
 * folder, apiKey, cloudName, ttl) plus the extra signed parameters that make
 * the signature single-asset: a server-chosen public_id under the caller's
 * uid, allowed_formats and overwrite=false.
 */
export function cloudinarySignRouter({ verifyFirebaseToken, credentials, now = Date.now }: CloudinarySignDeps): Router {
    const router = Router();
    router.post("/sign-cloudinary", verifyFirebaseToken, (req: Request, res: Response) => {
        const uid = verifiedUid(req);
        if (!credentials) throw new HttpError(503, "Media storage is not configured");
        parseOrThrow(SignRequestSchema, req.body ?? {});
        const timestamp = Math.round(now() / 1000);
        const folder = EVIDENCE_FOLDER;
        const publicId = newPublicId(uid);
        const allowedFormats = ALLOWED_FORMATS.join(",");
        const signature = apiSignRequest(
            { allowed_formats: allowedFormats, folder, overwrite: "false", public_id: publicId, timestamp },
            credentials.apiSecret,
            credentials.algorithm
        );
        res.set("Cache-Control", "no-store");
        res.json({
            signature,
            timestamp,
            folder,
            apiKey: credentials.apiKey,
            cloudName: credentials.cloudName,
            ttl: SIGNATURE_TTL_S,
            publicId,
            assetId: assetIdOf(publicId),
            allowedFormats,
            overwrite: false,
            uploadUrl: credentials.uploadUrl,
            expiresAt: new Date((timestamp + SIGNATURE_TTL_S) * 1000).toISOString()
        });
    });
    return router;
}

export default cloudinarySignRouter;
