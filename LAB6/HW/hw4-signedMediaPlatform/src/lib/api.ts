import { z } from "zod";
import { getIdToken } from "./firebase";
import { PostSchema, type Post } from "../feed/types";

export class ApiError extends Error {
    constructor(
        readonly status: number,
        message: string,
        readonly details: Record<string, string> = {}
    ) {
        super(message);
        this.name = "ApiError";
    }
}

const ErrorBodySchema = z.object({ error: z.string(), details: z.record(z.string(), z.string()).optional() });

async function readError(res: Response): Promise<ApiError> {
    const body = ErrorBodySchema.safeParse(await res.json().catch(() => null));
    return body.success
        ? new ApiError(res.status, body.data.error, body.data.details)
        : new ApiError(res.status, `Request failed (${res.status})`);
}

async function authHeaders(): Promise<Record<string, string>> {
    const token = await getIdToken();
    if (!token) throw new ApiError(401, "Sign in first");
    return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

export async function fetchPosts(signal?: AbortSignal): Promise<Post[]> {
    const res = await fetch("/api/v2/posts?limit=20", { signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw await readError(res);
    return z.object({ posts: z.array(PostSchema) }).parse(await res.json()).posts;
}

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

/** Server-chosen public_id: <uid>/<uuid>, stored under the evidence-feed folder. */
export const PUBLIC_ID = /^[\w-]{1,128}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const EVIDENCE_FOLDER = "evidence-feed";
/** Stored Cloudinary asset id: evidence-feed/<uid>/<uuid>. */
export const ASSET_ID = new RegExp(`^${EVIDENCE_FOLDER}/${PUBLIC_ID.source.slice(1)}`);

/**
 * Response of POST /api/v2/media/sign-cloudinary (HW4 contract fields plus
 * the extra signed parameters). Strict: an unexpected field such as a leaked
 * secret makes the client refuse the response.
 */
export const SignedUploadSchema = z.strictObject({
    signature: z.string().regex(/^[0-9a-f]{40,64}$/),
    timestamp: z.number().int().positive(),
    folder: z.literal(EVIDENCE_FOLDER),
    apiKey: z.string().min(1),
    cloudName: z.string().min(1),
    ttl: z.number().int().min(1).max(3600),
    publicId: z.string().regex(PUBLIC_ID),
    assetId: z.string().regex(ASSET_ID),
    allowedFormats: z.literal("jpg,png,webp"),
    overwrite: z.literal(false),
    uploadUrl: z.url({ protocol: /^https?$/ }),
    expiresAt: z.iso.datetime()
});
export type SignedUpload = z.infer<typeof SignedUploadSchema>;

/** Step 1: send only metadata, receive the signed upload parameters (valid for at most 1 hour). */
export async function signUpload(file: File): Promise<SignedUpload> {
    const res = await fetch("/api/v2/media/sign-cloudinary", {
        method: "POST",
        headers: { ...(await authHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type, size: file.size })
    });
    if (!res.ok) throw await readError(res);
    const signed = SignedUploadSchema.parse(await res.json());
    if (signed.assetId !== `${signed.folder}/${signed.publicId}`) throw new TypeError("Signed asset id mismatch");
    return signed;
}

// Step 2 (browser → Cloudinary FormData POST with progress) lives in ./upload.ts.

export interface NewPost {
    caption: string;
    sourceUrl?: string;
    mediaPublicId?: string;
    /** Idempotency key: the same submit retried never creates a second post. */
    clientId: string;
}

/** Client-side mirror of the API's CreatePostSchema, applied before any request. */
export const NewPostSchema = z.strictObject({
    caption: z.string().trim().min(1, { error: "Write a caption" }).max(500, { error: "Use at most 500 characters" }),
    sourceUrl: z
        .string()
        .trim()
        .transform((v) => (v ? v : undefined))
        .pipe(z.url({ protocol: /^https?$/, error: "Enter an http(s) link" }).max(500, { error: "Use at most 500 characters" }).optional())
        .optional(),
    mediaPublicId: z.string().regex(ASSET_ID).optional(),
    clientId: z.uuid()
});
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const newPostMatches: Exact<z.output<typeof NewPostSchema>, NewPost> = true;

/** Step 3: lightweight JSON metadata referencing the uploaded object. */
export async function createPost(post: NewPost): Promise<Post> {
    const res = await fetch("/api/v2/posts", {
        method: "POST",
        headers: { ...(await authHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify(post)
    });
    if (!res.ok) throw await readError(res);
    return z.object({ post: PostSchema }).parse(await res.json()).post;
}

export type ReactionKind = "likes" | "verifications";

/** Idempotent reaction set (PUT) / unset (DELETE); returns the updated post. */
export async function setReaction(postId: string, kind: ReactionKind, on: boolean): Promise<Post> {
    if (!/^[a-f0-9]{24}$/.test(postId)) throw new TypeError(`Invalid post id: ${postId}`);
    const res = await fetch(`/api/v2/posts/${postId}/${kind}`, { method: on ? "PUT" : "DELETE", headers: await authHeaders() });
    if (!res.ok) throw await readError(res);
    return z.object({ post: PostSchema }).parse(await res.json()).post;
}
