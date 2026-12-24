import { useState } from "react";
import { EvidencePostCard } from "../components/EvidencePostCard";
import { setReaction, type ReactionKind } from "../lib/api";
import { withReaction, type ReactionField } from "./postDelta";
import type { Post } from "./types";

export interface PostProps {
    post: Post;
    /** Signed-in viewer's uid, or null when signed out. */
    viewerUid: string | null;
    onUpdated: (post: Post) => void;
    onRequireSignIn: () => void;
}

const FIELD: Record<ReactionKind, ReactionField> = { likes: "likedBy", verifications: "verifiedBy" };

interface OptimisticReaction {
    kind: ReactionKind;
    on: boolean;
}

function plural(n: number, word: string) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function permalink(post: Post): string {
    return `${window.location.origin}/#post-${post._id}`;
}

export function PostCard({ post: confirmed, viewerUid, onUpdated, onRequireSignIn }: PostProps) {
    const [pending, setPending] = useState<ReactionKind | null>(null);
    const [optimistic, setOptimistic] = useState<OptimisticReaction | null>(null);
    const [error, setError] = useState("");
    const [shared, setShared] = useState(false);
    // Optimistic update: show the toggle at once, overlaid on the latest
    // confirmed post (so concurrent Pusher deltas from others still show).
    const post = optimistic && viewerUid ? withReaction(confirmed, FIELD[optimistic.kind], viewerUid, optimistic.on) : confirmed;
    const liked = viewerUid !== null && post.likedBy.includes(viewerUid);
    const verified = viewerUid !== null && post.verifiedBy.includes(viewerUid);
    const isOwn = viewerUid === post.authorUid;

    async function toggle(kind: ReactionKind, on: boolean) {
        if (!viewerUid) return onRequireSignIn();
        if (pending) return;
        setPending(kind);
        setOptimistic({ kind, on });
        setError("");
        try {
            onUpdated(await setReaction(post._id, kind, on));
        } catch {
            // Rollback: dropping the overlay restores the last confirmed state.
            setError(kind === "likes" ? "Could not update your like; it was undone." : "Could not update your verification; it was undone.");
        } finally {
            setOptimistic(null);
            setPending(null);
        }
    }

    async function share() {
        const url = permalink(post);
        try {
            if (typeof navigator.share === "function") {
                await navigator.share({ title: `Evidence from ${post.authorName}`, text: post.caption, url });
            } else {
                await navigator.clipboard.writeText(url);
            }
            setShared(true);
            setError("");
        } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") return; // user closed the share sheet
            setError("Could not share this post.");
        }
    }

    return (
        <EvidencePostCard post={post} verified={verified} busy={pending === "verifications"} onToggleVerified={isOwn ? null : (next) => void toggle("verifications", next)}>
            <button
                type="button"
                className="post_option"
                aria-pressed={liked}
                aria-busy={pending === "likes" || undefined}
                aria-label={`Like ${post.authorName}'s evidence, ${plural(post.likedBy.length, "like")}`}
                onClick={() => void toggle("likes", !liked)}
            >
                <span aria-hidden="true">{liked ? "♥" : "♡"}</span> Like
            </button>
            <span className="count" aria-hidden="true">{post.likedBy.length}</span>
            {/* Share is an action, not a toggle: no aria-pressed, a constant name, and the outcome as status text. */}
            <button type="button" className="post_option" aria-label={`Share ${post.authorName}'s evidence`} onClick={() => void share()}>
                <span aria-hidden="true">↗</span> Share
            </button>
            <p role="status" className="share-status">{shared ? "Link shared." : ""}</p>
            <p role="alert" className="form-error">{error}</p>
        </EvidencePostCard>
    );
}
