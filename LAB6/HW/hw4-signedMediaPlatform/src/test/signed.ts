import type { SignedUpload } from "../lib/api";
import type { UploadResult } from "../lib/upload";

const PUBLIC_ID = "ana/00000000-0000-4000-8000-000000000000";
const ASSET_ID = `evidence-feed/${PUBLIC_ID}`;

export const SIGNED: SignedUpload = {
    signature: "a".repeat(40),
    timestamp: 1797580000,
    folder: "evidence-feed",
    apiKey: "public-api-key",
    cloudName: "demo",
    ttl: 3600,
    publicId: PUBLIC_ID,
    assetId: ASSET_ID,
    allowedFormats: "jpg,png,webp",
    overwrite: false,
    uploadUrl: "https://api.cloudinary.example/v1_1/demo/image/upload",
    expiresAt: "2026-12-18T11:06:40.000Z"
};

export const RESULT: UploadResult = {
    public_id: ASSET_ID,
    secure_url: `https://cdn.example/demo/image/upload/v1/${ASSET_ID}.png`,
    format: "png",
    bytes: 4,
    width: 1,
    height: 1
};

export function pngFile(bytes = 4, name = "frame.png") {
    const data = new Uint8Array(bytes);
    data.set([0x89, 0x50, 0x4e, 0x47].slice(0, bytes));
    return new File([data], name, { type: "image/png" });
}
