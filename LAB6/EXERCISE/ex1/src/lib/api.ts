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

export const SignedUploadSchema = z.object({
    uploadUrl: z.url({ protocol: /^https?$/ }),
    method: z.literal("PUT"),
    headers: z.object({ "Content-Type": z.enum(ACCEPTED_IMAGE_TYPES) }),
    key: z.string().regex(/^uploads\/[\w-]+\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/),
    publicUrl: z.url({ protocol: /^https?$/ }),
    expiresIn: z.number().int().min(1).max(300)
});
export type SignedUpload = z.infer<typeof SignedUploadSchema>;

/** Step 1 (slide 1.1): send only metadata, receive a short-lived upload URL. */
export async function signUpload(file: File): Promise<SignedUpload> {
    const res = await fetch("/api/v2/media/sign", {
        method: "POST",
        headers: { ...(await authHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type, size: file.size })
    });
    if (!res.ok) throw await readError(res);
    return SignedUploadSchema.parse(await res.json());
}

/** Step 2: the browser PUTs the bytes straight to object storage (never via Express). */
export async function uploadToStorage(signed: SignedUpload, file: File): Promise<void> {
    const res = await fetch(signed.uploadUrl, { method: signed.method, headers: signed.headers, body: file });
    if (!res.ok) throw new ApiError(res.status, "The image upload was rejected by storage");
}

export interface NewPost {
    caption: string;
    sourceUrl?: string;
    mediaKey?: string;
}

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
