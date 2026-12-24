import type { Post } from "./types";

function newestFirst(a: Post, b: Post): number {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a._id < b._id ? 1 : a._id > b._id ? -1 : 0;
}

function isNewer(candidate: Post, existing: Post): boolean {
    if (candidate.rev !== existing.rev) return candidate.rev > existing.rev;
    return candidate.updatedAt > existing.updatedAt;
}

/**
 * Delta-state sync (0.2): merges incoming posts into the current list instead
 * of refetching /posts. Deduplicated by _id — the uploader receives its own
 * post twice (HTTP response + Pusher echo), and a reconnect may redeliver —
 * and an existing entry is only replaced by a strictly newer `updatedAt`, so
 * an out-of-order stale delta cannot roll back a like/verify count.
 * Returns the same array reference when nothing changed (no re-render).
 */
export function mergePosts(current: readonly Post[], incoming: readonly Post[]): Post[] {
    if (incoming.length === 0) return current as Post[];
    const byId = new Map(current.map((p) => [p._id, p]));
    let changed = false;
    for (const post of incoming) {
        const existing = byId.get(post._id);
        if (!existing || isNewer(post, existing)) {
            byId.set(post._id, post);
            changed = true;
        }
    }
    return changed ? [...byId.values()].sort(newestFirst) : (current as Post[]);
}

export type ReactionField = "likedBy" | "verifiedBy";

/**
 * Optimistic reaction: the post as it will look once the server applies
 * `on`/off for `uid`. Idempotent (a set already containing uid is unchanged),
 * so overlaying it on a Pusher delta that already includes the change never
 * double-counts. Returns the same object when nothing changes.
 */
export function withReaction(post: Post, field: ReactionField, uid: string, on: boolean): Post {
    const has = post[field].includes(uid);
    if (has === on) return post;
    return { ...post, [field]: on ? [...post[field], uid] : post[field].filter((u) => u !== uid) };
}
