import { createHash } from "node:crypto";

/** Parameters Cloudinary never includes in the signature. */
const UNSIGNED = new Set(["file", "cloud_name", "resource_type", "api_key", "signature"]);

/**
 * Cloudinary upload signature: every other parameter, sorted by name, joined
 * as `k=v&k2=v2`, with the API secret appended, hashed (SHA-1 by default,
 * SHA-256 when the account is configured for it). Empty values are skipped.
 */
export function signCloudinaryParams(params, apiSecret, algorithm = "sha256") {
    if (typeof apiSecret !== "string" || apiSecret.length === 0) throw new TypeError("apiSecret is required");
    const payload = Object.entries(params)
        .filter(([key, value]) => !UNSIGNED.has(key) && value !== undefined && value !== null && value !== "")
        .map(([key, value]) => [key, Array.isArray(value) ? value.join(",") : String(value)])
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => `${key}=${value}`)
        .join("&");
    return createHash(algorithm).update(payload + apiSecret).digest("hex");
}
