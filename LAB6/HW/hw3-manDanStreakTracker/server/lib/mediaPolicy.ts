import { z } from 'zod';

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
/** Sprint 2 contract: short-lived 120-second presigned signatures. */
export const SIGNED_URL_TTL_SECONDS = 120;
export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

/** Sprint 2 contract schema, kept strict so unknown keys are rejected. */
export const SignRequestSchema = z.strictObject({
  mimeType: z.enum(MEDIA_TYPES, { error: 'Only image/jpeg, image/png or image/webp' }),
  size: z.number().int().min(1, { error: 'File is empty' }).max(MAX_MEDIA_BYTES, { error: 'File must be 5 MB or smaller' }),
});

/** Bytes needed to recognise JPEG, PNG and WebP signatures. */
export const SNIFF_BYTES = 16;

/** Real image type from the leading bytes (magic numbers); the declared MIME type is not trusted. */
export function sniffImageType(head: Uint8Array): MediaType | null {
  const b = (i: number) => head[i];
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'image/jpeg';
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b(i) === v)) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (head.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Key extension for a MIME type: the contract's `mimeType.split('/')[1]`. */
export const extensionOf = (mimeType: MediaType): string => mimeType.slice('image/'.length);
