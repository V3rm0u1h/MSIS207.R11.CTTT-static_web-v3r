const REQUIRED = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
const ALGORITHMS = new Set(["sha1", "sha256"]);

/**
 * Cloudinary media provider (signed direct upload). Every value comes from
 * process.env; the API secret never leaves the server. The browser receives
 * only the signed parameters from POST /api/v2/media/sign-cloudinary.
 * Base URLs are overridable for the local stand-in. Returns null when any
 * credential is missing, so no route can ever sign with an undefined secret.
 */
export function createCloudinary(env = process.env, { fetchImpl = fetch } = {}) {
    if (REQUIRED.some((name) => !env[name])) return null;
    const cloud = env.CLOUDINARY_CLOUD_NAME;
    const apiKey = env.CLOUDINARY_API_KEY;
    const apiSecret = env.CLOUDINARY_API_SECRET;
    // SHA-1 is Cloudinary's (and the SDK's) default; accounts can switch to SHA-256.
    const algorithm = env.CLOUDINARY_SIGNATURE_ALGORITHM || "sha1";
    if (!ALGORITHMS.has(algorithm)) throw new TypeError("CLOUDINARY_SIGNATURE_ALGORITHM must be sha1 or sha256");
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
        /** Server-only signing material for routes/cloudinarySign.ts. */
        credentials: { cloudName: cloud, apiKey, apiSecret, algorithm, uploadUrl: `${apiBase}/v1_1/${cloud}/image/upload` },
        /** Admin API: the stored resource, or null when it does not exist. */
        getResource: (publicId) => admin("GET", `/resources/image/upload/${publicId.split("/").map(encodeURIComponent).join("/")}`),
        deleteResource: (publicId) =>
            admin("DELETE", `/resources/image/upload?public_ids[]=${encodeURIComponent(publicId)}`).catch(() => null)
    };
}
