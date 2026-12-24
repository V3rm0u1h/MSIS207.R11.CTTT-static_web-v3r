import { useState } from "react";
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

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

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
    const titleId = `post-${post._id}-author`;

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
        <article id={`post-${post._id}`} className="post" aria-labelledby={titleId}>
            <header>
                <h3 id={titleId}>{post.authorName}</h3>
                <time dateTime={post.createdAt}>{dateFormat.format(new Date(post.createdAt))} UTC</time>
            </header>
            <p className="caption">{post.caption}</p>
            {post.mediaUrl ? <img src={post.mediaUrl} alt={`Evidence image: ${post.caption}`} loading="lazy" width={640} height={360} /> : null}
            {post.sourceUrl ? (
                <p className="source">
                    Source: <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">{new URL(post.sourceUrl).hostname}</a>
                </p>
            ) : null}
            <footer>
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
                {isOwn ? (
                    <p className="own-badge">Your evidence · {plural(post.verifiedBy.length, "verification")}</p>
                ) : (
                    <button
                        type="button"
                        className="post_option"
                        aria-pressed={verified}
                        aria-busy={pending === "verifications" || undefined}
                        aria-label={`Verify ${post.authorName}'s evidence, ${plural(post.verifiedBy.length, "verification")}`}
                        onClick={() => void toggle("verifications", !verified)}
                    >
                        <span aria-hidden="true">{verified ? "✔" : "✓"}</span> Verify
                    </button>
                )}
                {isOwn ? null : <span className="count" aria-hidden="true">{post.verifiedBy.length}</span>}
                <button
                    type="button"
                    className="post_option"
                    aria-pressed={shared}
                    aria-label={`Share ${post.authorName}'s evidence${shared ? ", link shared" : ""}`}
                    onClick={() => void share()}
                >
                    <span aria-hidden="true">↗</span> Share
                </button>
            </footer>
            <p role="alert" className="form-error">{error}</p>
        </article>
    );
}
