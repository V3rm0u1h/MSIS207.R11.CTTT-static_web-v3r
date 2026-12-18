import { useState } from "react";
import type { Post } from "./types";
import type { FeedStatus } from "./useEvidenceFeed";

interface PostStreamProps {
    posts: readonly Post[];
    status: FeedStatus;
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function PostOptions({ post }: { post: Post }) {
    const [copied, setCopied] = useState(false);
    if (!post.sourceUrl) return null;
    const source = post.sourceUrl;
    // Was a clickable <div className="post_option">: now a real, focusable button.
    return (
        <button
            type="button"
            className="post_option"
            aria-label={`Copy source link for ${post.authorName}'s post`}
            onClick={() => {
                void navigator.clipboard?.writeText(source).then(() => setCopied(true), () => setCopied(false));
            }}
        >
            {copied ? "Link copied" : "Copy source link"}
        </button>
    );
}

export function PostStream({ posts, status }: PostStreamProps) {
    if (status === "loading") return <p role="status">Loading evidence…</p>;
    if (status === "error") return <p role="alert">The feed could not be loaded.</p>;
    if (posts.length === 0) return <p>No evidence has been posted yet.</p>;
    return (
        <ol className="post-stream" aria-label="Evidence posts">
            {posts.map((post) => (
                <li key={post._id}>
                    <article className="post" aria-labelledby={`post-${post._id}-author`}>
                        <header>
                            <h3 id={`post-${post._id}-author`}>{post.authorName}</h3>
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
                            <PostOptions post={post} />
                        </footer>
                    </article>
                </li>
            ))}
        </ol>
    );
}
