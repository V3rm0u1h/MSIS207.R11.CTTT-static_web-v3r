import { PostCard } from "./PostCard";
import { isTrustedMediaUrl, type PendingPost, type Post } from "./types";
import type { FeedStatus } from "./useEvidenceFeed";

interface PostStreamProps {
    posts: readonly Post[];
    /** Optimistic posts, shown above the confirmed ones (they are the newest). */
    pending?: readonly PendingPost[];
    status: FeedStatus;
    viewerUid: string | null;
    onUpdated: (post: Post) => void;
    onRequireSignIn: () => void;
}

/** Card for a post the server has not confirmed yet: no reactions, marked busy. */
export function PendingPostCard({ post }: { post: PendingPost }) {
    const titleId = `pending-${post.clientId}-author`;
    return (
        <article className="post post-pending" aria-labelledby={titleId} aria-busy="true">
            <header>
                <h3 id={titleId}>{post.authorName}</h3>
                <p className="pending-note">Posting…</p>
            </header>
            <p className="caption">{post.caption}</p>
            {post.mediaUrl && isTrustedMediaUrl(post.mediaUrl) ? (
                <img src={post.mediaUrl} alt={`Evidence photo posted by ${post.authorName}`} width={640} height={360} />
            ) : null}
            {post.sourceUrl ? <p className="source">Source: {new URL(post.sourceUrl).hostname}</p> : null}
        </article>
    );
}

export function PostStream({ posts, pending = [], status, viewerUid, onUpdated, onRequireSignIn }: PostStreamProps) {
    if (status === "loading" && pending.length === 0) return <p role="status">Loading evidence…</p>;
    if (status === "error" && pending.length === 0) return <p role="alert">The feed could not be loaded.</p>;
    if (posts.length === 0 && pending.length === 0) return <p>No evidence has been posted yet.</p>;
    return (
        <ol className="post-stream" aria-label="Evidence posts">
            {pending.map((post) => (
                <li key={`pending-${post.clientId}`}>
                    <PendingPostCard post={post} />
                </li>
            ))}
            {posts.map((post) => (
                <li key={post._id}>
                    <PostCard post={post} viewerUid={viewerUid} onUpdated={onUpdated} onRequireSignIn={onRequireSignIn} />
                </li>
            ))}
        </ol>
    );
}
