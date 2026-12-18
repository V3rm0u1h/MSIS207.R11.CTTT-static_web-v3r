import { PostCard } from "./PostCard";
import type { Post } from "./types";
import type { FeedStatus } from "./useEvidenceFeed";

interface PostStreamProps {
    posts: readonly Post[];
    status: FeedStatus;
    viewerUid: string | null;
    onUpdated: (post: Post) => void;
    onRequireSignIn: () => void;
}

export function PostStream({ posts, status, viewerUid, onUpdated, onRequireSignIn }: PostStreamProps) {
    if (status === "loading") return <p role="status">Loading evidence…</p>;
    if (status === "error") return <p role="alert">The feed could not be loaded.</p>;
    if (posts.length === 0) return <p>No evidence has been posted yet.</p>;
    return (
        <ol className="post-stream" aria-label="Evidence posts">
            {posts.map((post) => (
                <li key={post._id}>
                    <PostCard post={post} viewerUid={viewerUid} onUpdated={onUpdated} onRequireSignIn={onRequireSignIn} />
                </li>
            ))}
        </ol>
    );
}
