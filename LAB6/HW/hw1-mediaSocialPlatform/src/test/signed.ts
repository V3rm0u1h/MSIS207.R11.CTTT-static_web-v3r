import type { SignedUpload } from "../lib/api";
import type { UploadResult } from "../lib/upload";

const PUBLIC_ID = "evidence/ana/00000000-0000-4000-8000-000000000000";

export const SIGNED: SignedUpload = {
    provider: "cloudinary",
    method: "POST",
    uploadUrl: "https://api.cloudinary.example/v1_1/demo/image/upload",
    publicId: PUBLIC_ID,
    fields: {
        allowed_formats: "jpg,png,webp",
        api_key: "public-api-key",
        overwrite: "false",
        public_id: PUBLIC_ID,
        signature: "a".repeat(64),
        timestamp: "1797580000"
    },
    expiresIn: 300,
    expiresAt: "2026-12-18T10:05:00.000Z"
};

export const RESULT: UploadResult = {
    public_id: PUBLIC_ID,
    secure_url: `https://cdn.example/evidence/${PUBLIC_ID}.png`,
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
