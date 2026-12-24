import type { ReactNode } from 'react';
import type { Post } from '../types/post';

export interface FanReactionsProps {
  posts: readonly Post[];
  status: 'loading' | 'ready' | 'error' | 'offline';
  /** The composer (Sprint 2 MediaUpload), rendered above the list. */
  composer?: ReactNode;
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export function FanReactions({ posts, status, composer }: FanReactionsProps) {
  return (
    <section className="card reactions" aria-labelledby="reactions-heading" aria-busy={status === 'loading'}>
      <h2 id="reactions-heading">Post-match fan reactions</h2>
      {composer}
      {status === 'offline' ? <p className="muted">Fan reactions need the live API; this static demo shows the table only.</p> : null}
      {status === 'error' ? <p role="alert">Fan reactions could not be loaded. The table above is still live.</p> : null}
      {status === 'ready' && posts.length === 0 ? <p className="muted">No reactions yet. Be the first after the final whistle.</p> : null}
      <ol className="reaction-list">
        {posts.map((post) => (
          <li key={post._id}>
            <article className="reaction" aria-labelledby={`reaction-${post._id}`}>
              <header>
                <h3 id={`reaction-${post._id}`}>{post.username}</h3>
                <time dateTime={post.createdAt}>{dateFormat.format(new Date(post.createdAt))} UTC</time>
              </header>
              <figure>
                <img src={post.mediaUrl} alt={`Photo posted by ${post.username}`} loading="lazy" decoding="async" width="640" height="480" />
                <figcaption>{post.caption}</figcaption>
              </figure>
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}
