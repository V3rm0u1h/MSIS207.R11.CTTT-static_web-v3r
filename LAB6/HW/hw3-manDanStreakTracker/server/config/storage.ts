import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { MAX_MEDIA_BYTES, MEDIA_TYPES, SIGNED_URL_TTL_SECONDS, sniffImageType, SNIFF_BYTES, type MediaType } from '../lib/mediaPolicy';

const REQUIRED = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'CDN_BASE_URL'] as const;

export interface MediaStorage {
  cdnBaseUrl: string;
  publicUrl(key: string): string;
  /** Presigned PUT bound to the exact Content-Type and Content-Length. */
  signPut(input: { key: string; mimeType: MediaType; size: number }): Promise<string>;
  /** True when the stored object obeys the media policy (type, size, magic bytes); removes it otherwise. */
  verify(key: string): Promise<boolean>;
}

/**
 * Cloudflare R2 / AWS S3 via the S3 API (the local stand-in in dev and CI).
 * Every value comes from the server environment; the browser only ever sees
 * a short-lived URL. Returns null when storage is not configured.
 */
export function createStorage(env: NodeJS.ProcessEnv = process.env): MediaStorage | null {
  const [endpoint, bucket, accessKeyId, secretAccessKey, cdn] = REQUIRED.map((name) => env[name]);
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !cdn) return null;
  // `region: 'auto'` alone (as on the slide) has no endpoint or credentials: R2 needs both.
  const s3 = new S3Client({
    region: env['R2_REGION'] ?? 'auto',
    endpoint,
    forcePathStyle: env['R2_FORCE_PATH_STYLE'] !== 'false',
    credentials: { accessKeyId, secretAccessKey },
    // SDK >= 3.729 would add a CRC32 of the empty presign-time body to PUT URLs.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  const cdnBaseUrl = cdn.replace(/\/+$/, '');

  return {
    cdnBaseUrl,
    publicUrl: (key) => `${cdnBaseUrl}/${key}`,
    signPut: ({ key, mimeType, size }) =>
      getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mimeType, ContentLength: size }), {
        expiresIn: SIGNED_URL_TTL_SECONDS,
        // Signing content-length makes the 5 MB limit binding on the PUT itself.
        signableHeaders: new Set(['content-type', 'content-length']),
      }),
    async verify(key) {
      let head;
      try {
        head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      } catch {
        return false;
      }
      const type = head.ContentType ?? '';
      let ok = (MEDIA_TYPES as readonly string[]).includes(type) && (head.ContentLength ?? Infinity) <= MAX_MEDIA_BYTES;
      if (ok) {
        const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${SNIFF_BYTES - 1}` }));
        const bytes = out.Body ? await out.Body.transformToByteArray() : new Uint8Array();
        ok = sniffImageType(bytes) === type;
      }
      if (!ok) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined);
      return ok;
    },
  };
}
