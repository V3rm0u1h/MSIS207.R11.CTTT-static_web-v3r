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

export async function fetchPosts(signal?: AbortSignal): Promise<Post[]> {
    const res = await fetch("/api/posts?limit=20", { signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw await readError(res);
    return z.object({ posts: z.array(PostSchema) }).parse(await res.json()).posts;
}

/**
 * Sends the browser's native FormData (0.2): fetch sets
 * `multipart/form-data; boundary=…` itself. No Node `form-data` package and no
 * hand-written Content-Type header (which would drop the boundary).
 */
export async function createPost(form: FormData): Promise<Post> {
    const token = await getIdToken();
    if (!token) throw new ApiError(401, "Sign in to post evidence");
    const res = await fetch("/api/posts", {
        method: "POST",
        body: form,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    if (!res.ok) throw await readError(res);
    return z.object({ post: PostSchema }).parse(await res.json()).post;
}

export type ReactionKind = "likes" | "verifications";

/** Idempotent reaction set (PUT) / unset (DELETE); returns the updated post. */
export async function setReaction(postId: string, kind: ReactionKind, on: boolean): Promise<Post> {
    if (!/^[a-f0-9]{24}$/.test(postId)) throw new TypeError(`Invalid post id: ${postId}`);
    const token = await getIdToken();
    if (!token) throw new ApiError(401, "Sign in to react");
    const res = await fetch(`/api/posts/${postId}/${kind}`, {
        method: on ? "PUT" : "DELETE",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    if (!res.ok) throw await readError(res);
    return z.object({ post: PostSchema }).parse(await res.json()).post;
}
