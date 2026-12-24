import { z } from "zod";

/** A feed post as served by GET /api/posts and broadcast over Pusher. */
export interface Post {
    _id: string;
    authorUid: string;
    authorName: string;
    caption: string;
    sourceUrl: string | null;
    mediaUrl: string | null;
    /** Idempotency key sent by the submitting client, or null. */
    clientId: string | null;
    likedBy: string[];
    verifiedBy: string[];
    /** Server revision, bumped by every reaction change. */
    rev: number;
    createdAt: string;
    updatedAt: string;
}

const isoDate = z.iso.datetime({ offset: true });

/**
 * Media must come from the configured storage/CDN base (VITE_MEDIA_BASE_URL),
 * so a forged delta cannot point <img> at an arbitrary host. Without the
 * variable no media URL is accepted at all.
 */
export function isTrustedMediaUrl(url: string, base: unknown = import.meta.env.VITE_MEDIA_BASE_URL): boolean {
    if (typeof base !== "string" || !/^https?:\/\//.test(base)) return false;
    const prefix = base.replace(/\/+$/, "") + "/";
    return url.startsWith(prefix) && !url.slice(prefix.length).split("/").includes("..");
}

/** Runtime guard for untrusted network payloads (REST bodies and Pusher deltas). */
export const PostSchema = z.object({
    _id: z.string().regex(/^[a-f0-9]{24}$/),
    authorUid: z.string().min(1),
    authorName: z.string().min(1),
    caption: z.string().min(1),
    sourceUrl: z.url({ protocol: /^https?$/ }).nullable(),
    // Public CDN URL of the object uploaded directly to storage.
    mediaUrl: z.url({ protocol: /^https?$/ }).refine((u) => isTrustedMediaUrl(u), { error: "Untrusted media origin" }).nullable(),
    clientId: z.uuid().nullable(),
    likedBy: z.array(z.string()),
    verifiedBy: z.array(z.string()),
    rev: z.number().int().min(0),
    createdAt: isoDate,
    updatedAt: isoDate
});

/**
 * A post the viewer has submitted but the API has not confirmed yet
 * (optimistic update). Lives only in this browser; replaced by the server
 * post carrying the same clientId (HTTP response or Pusher echo, whichever
 * comes first) or removed again if the request fails.
 */
export interface PendingPost {
    clientId: string;
    authorName: string;
    caption: string;
    sourceUrl: string | null;
    mediaUrl: string | null;
}

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const postSchemaMatches: Exact<z.output<typeof PostSchema>, Post> = true;

export function parsePost(value: unknown): Post | null {
    const result = PostSchema.safeParse(value);
    return result.success ? result.data : null;
}
