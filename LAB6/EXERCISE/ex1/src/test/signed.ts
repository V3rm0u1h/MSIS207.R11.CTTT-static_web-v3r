import type { SignedUpload } from "../lib/api";

export const SIGNED: SignedUpload = {
    uploadUrl: "https://store.example/evidence/uploads/ana/00000000-0000-4000-8000-000000000000.png?X-Amz-Signature=abc",
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    key: "uploads/ana/00000000-0000-4000-8000-000000000000.png",
    publicUrl: "https://cdn.example/evidence/uploads/ana/00000000-0000-4000-8000-000000000000.png",
    expiresIn: 300
};

export function pngFile(bytes = 4, name = "frame.png") {
    const data = new Uint8Array(bytes);
    data.set([0x89, 0x50, 0x4e, 0x47].slice(0, bytes));
    return new File([data], name, { type: "image/png" });
}
