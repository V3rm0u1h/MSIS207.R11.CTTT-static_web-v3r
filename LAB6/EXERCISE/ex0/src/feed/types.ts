import { z } from "zod";

/** A feed post as served by GET /api/posts and broadcast over Pusher. */
export interface Post {
    _id: string;
    authorUid: string;
    authorName: string;
    caption: string;
    sourceUrl: string | null;
    mediaUrl: string | null;
    likedBy: string[];
    verifiedBy: string[];
    /** Server revision, bumped by every reaction change. */
    rev: number;
    createdAt: string;
    updatedAt: string;
}

const isoDate = z.iso.datetime({ offset: true });

/** Runtime guard for untrusted network payloads (REST bodies and Pusher deltas). */
export const PostSchema = z.object({
    _id: z.string().regex(/^[a-f0-9]{24}$/),
    authorUid: z.string().min(1),
    authorName: z.string().min(1),
    caption: z.string().min(1),
    sourceUrl: z.url({ protocol: /^https?$/ }).nullable(),
    mediaUrl: z.string().regex(/^\/media\/[\w-]+\.(?:jpg|png|webp)$/).nullable(),
    likedBy: z.array(z.string()),
    verifiedBy: z.array(z.string()),
    rev: z.number().int().min(0),
    createdAt: isoDate,
    updatedAt: isoDate
});

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const postSchemaMatches: Exact<z.output<typeof PostSchema>, Post> = true;

export function parsePost(value: unknown): Post | null {
    const result = PostSchema.safeParse(value);
    return result.success ? result.data : null;
}
