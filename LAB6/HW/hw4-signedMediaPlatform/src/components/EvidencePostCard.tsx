import { useId, type ReactNode } from "react";
import type { Post } from "../feed/types";

export interface EvidencePostCardProps {
    post: Post;
    /** The viewer's verification, as the caller knows it (server state with any optimistic overlay). */
    verified: boolean;
    /** Called with the next state; null hides the toggle (the viewer's own post). */
    onToggleVerified: ((next: boolean) => void) | null;
    /** A verification request is in flight. */
    busy?: boolean;
    /** Further actions (Like, Share) rendered after the verify toggle. */
    children?: ReactNode;
}

/** Fixed locale and zone: the same text on every machine, so tests and screenshots do not drift. */
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * HW4 evidence card. Follows the contract's structure (article, h3 author,
 * time, lazy image, caption, aria-pressed toggle) with four corrections:
 * the list key belongs at the map site, the alt text does not repeat the
 * caption, the toggle's label stays constant while aria-pressed carries the
 * state (WAI-ARIA APG button pattern), and the verified state is owned by the
 * caller so it survives re-renders and is shared through the API.
 */
export function EvidencePostCard({ post, verified, onToggleVerified, busy = false, children }: EvidencePostCardProps) {
    const id = useId();
    const titleId = `${id}-author`;
    const countId = `${id}-verifications`;
    const count = plural(post.verifiedBy.length, "verification");
    return (
        <article id={`post-${post._id}`} className="post evidence-card" aria-labelledby={titleId}>
            <header>
                <h3 id={titleId}>{post.authorName}</h3>
                <time dateTime={post.createdAt}>{dateFormat.format(new Date(post.createdAt))} UTC</time>
            </header>
            {post.mediaUrl ? (
                <img className="media-preview" src={post.mediaUrl} alt={`Evidence photo posted by ${post.authorName}`} loading="lazy" width={640} height={360} />
            ) : null}
            <p className="caption">{post.caption}</p>
            {post.sourceUrl ? (
                <p className="source">
                    Source: <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">{new URL(post.sourceUrl).hostname}</a>
                </p>
            ) : null}
            <footer>
                {onToggleVerified ? (
                    <>
                        <button
                            type="button"
                            className="post_option verify-toggle"
                            aria-pressed={verified}
                            aria-busy={busy || undefined}
                            aria-describedby={`${titleId} ${countId}`}
                            onClick={() => onToggleVerified(!verified)}
                        >
                            <span aria-hidden="true">{verified ? "✔" : "✓"}</span> Verify Evidence
                        </button>
                        {verified ? <span className="verified-badge">Evidence Verified</span> : null}
                        <span id={countId} className="count">{count}</span>
                    </>
                ) : (
                    <p id={countId} className="own-badge">Your evidence · {count}</p>
                )}
                {children}
            </footer>
        </article>
    );
}
