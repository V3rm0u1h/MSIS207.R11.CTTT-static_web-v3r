import { z } from 'zod';
import { ApiError } from './api';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Tier 1 of the two-tier guard: checked in the browser before any signature is requested. */
export function checkFile(file: File): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return 'Choose a JPEG, PNG or WebP image.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'File exceeds 5MB limit.';
  return null;
}

export const SignedUploadSchema = z.strictObject({
  uploadUrl: z.url({ protocol: /^https?$/ }),
  publicUrl: z.url({ protocol: /^https?$/ }),
  expiresIn: z.number().int().positive(),
});
export type SignedUpload = z.infer<typeof SignedUploadSchema>;

export async function requestSignature(idToken: string, file: File, signal?: AbortSignal): Promise<SignedUpload> {
  const res = await fetch('/api/v2/media/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ mimeType: file.type, size: file.size }),
    ...(signal ? { signal } : {}),
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = z.object({ error: z.string() }).safeParse(body);
    throw new ApiError(res.status, message.success ? message.data.error : `Signing failed (${res.status})`);
  }
  return SignedUploadSchema.parse(body);
}

/**
 * PUTs the File (a Web API Blob) straight to R2/S3 with the presigned URL. No
 * Authorization header: the signature is in the URL. XMLHttpRequest is used
 * instead of fetch only because fetch exposes no upload progress events.
 */
export function putFile(uploadUrl: string, file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else reject(new ApiError(xhr.status, `Storage rejected the upload (${xhr.status})`));
    };
    xhr.onerror = () => reject(new ApiError(0, 'Network error during upload'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}
