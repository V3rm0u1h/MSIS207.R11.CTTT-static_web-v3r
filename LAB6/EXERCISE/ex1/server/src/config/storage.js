import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SIGNED_URL_TTL_SECONDS } from "../lib/mediaPolicy.js";

const REQUIRED = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "MEDIA_PUBLIC_BASE_URL"];

/**
 * S3-compatible object storage (Cloudflare R2 in production, the local
 * stand-in in dev/tests). All values come from process.env; the secret never
 * leaves the server — the browser only ever receives a short-lived URL.
 * Returns null when not configured.
 */
export function createStorage(env = process.env) {
    if (REQUIRED.some((name) => !env[name])) return null;
    const s3 = new S3Client({
        region: env.S3_REGION || "auto",
        endpoint: env.S3_ENDPOINT,
        forcePathStyle: env.S3_FORCE_PATH_STYLE !== "false",
        credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
        // SDK >= 3.729 adds a CRC32 of the (empty) presign-time body to PUT
        // URLs by default, which R2/S3 then reject for the real bytes.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED"
    });
    const bucket = env.S3_BUCKET;
    const publicBase = env.MEDIA_PUBLIC_BASE_URL.replace(/\/+$/, "");

    return {
        bucket,
        publicUrl: (key) => `${publicBase}/${key.split("/").map(encodeURIComponent).join("/")}`,
        /** Presigned PUT bound to the exact Content-Type and Content-Length. */
        signPut: ({ key, contentType, size, expiresIn }) => {
            if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > SIGNED_URL_TTL_SECONDS) {
                throw new RangeError(`expiresIn must be 1..${SIGNED_URL_TTL_SECONDS} seconds`);
            }
            return getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }), {
                expiresIn,
                signableHeaders: new Set(["content-type", "content-length"])
            });
        },
        /** Server-side upload (multipart fallback route). */
        put: (key, body, contentType) =>
            s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, ContentLength: body.length })),
        head: async (key) => {
            try {
                const out = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
                return { size: out.ContentLength ?? 0, contentType: out.ContentType ?? "" };
            } catch (err) {
                if (err?.$metadata?.httpStatusCode === 404 || err?.name === "NotFound") return null;
                throw err;
            }
        },
        readHead: async (key, bytes) => {
            const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
            return Buffer.from(await out.Body.transformToByteArray());
        },
        remove: (key) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    };
}
