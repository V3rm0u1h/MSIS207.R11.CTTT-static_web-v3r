import { signCloudinaryParams } from "../lib/cloudinarySignature.js";

const REQUIRED = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];

/** Cloudinary accepts a signed upload for one hour after its `timestamp`. */
export const CLOUDINARY_SIGNATURE_WINDOW_S = 3600;
/** Our own validity: back-date the timestamp so the signature dies after 300 s. */
export const SIGNED_UPLOAD_TTL_S = 300;

/**
 * Cloudinary media provider (signed direct upload). Every value comes from
 * process.env; the API secret never leaves the server — the browser receives
 * only the signed parameters. Base URLs are overridable for the local
 * stand-in. Returns null when not configured.
 */
export function createCloudinary(env = process.env, { now = () => Date.now(), fetchImpl = fetch } = {}) {
    if (REQUIRED.some((name) => !env[name])) return null;
    const cloud = env.CLOUDINARY_CLOUD_NAME;
    const apiKey = env.CLOUDINARY_API_KEY;
    const apiSecret = env.CLOUDINARY_API_SECRET;
    const algorithm = env.CLOUDINARY_SIGNATURE_ALGORITHM || "sha256";
    const apiBase = (env.CLOUDINARY_API_BASE || "https://api.cloudinary.com").replace(/\/+$/, "");
    const deliveryBase = (env.CLOUDINARY_DELIVERY_BASE || "https://res.cloudinary.com").replace(/\/+$/, "");
    const adminAuth = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;

    async function admin(method, path) {
        const res = await fetchImpl(`${apiBase}/v1_1/${cloud}${path}`, { method, headers: { Authorization: adminAuth } });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`Cloudinary admin ${method} ${path} failed (${res.status})`);
        return res.json();
    }

    return {
        cloud,
        deliveryPrefix: `${deliveryBase}/${cloud}/image/upload/`,
        /** Signed parameters for one upload of one image to a server-chosen public_id. */
        signUpload({ publicId, allowedFormats }) {
            const timestamp = Math.floor(now() / 1000) - (CLOUDINARY_SIGNATURE_WINDOW_S - SIGNED_UPLOAD_TTL_S);
            const params = { allowed_formats: allowedFormats.join(","), overwrite: "false", public_id: publicId, timestamp: String(timestamp) };
            return {
                uploadUrl: `${apiBase}/v1_1/${cloud}/image/upload`,
                fields: { ...params, api_key: apiKey, signature: signCloudinaryParams(params, apiSecret, algorithm) },
                expiresAt: new Date((timestamp + CLOUDINARY_SIGNATURE_WINDOW_S) * 1000).toISOString()
            };
        },
        /** Admin API: the stored resource, or null when it does not exist. */
        getResource: (publicId) => admin("GET", `/resources/image/upload/${publicId.split("/").map(encodeURIComponent).join("/")}`),
        deleteResource: (publicId) =>
            admin("DELETE", `/resources/image/upload?public_ids[]=${encodeURIComponent(publicId)}`).catch(() => null)
    };
}
