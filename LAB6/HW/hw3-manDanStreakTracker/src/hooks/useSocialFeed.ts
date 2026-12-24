import { useCallback, useEffect, useMemo, useState } from 'react';
import { acquirePusher } from '../lib/realtime';
import { PostSchema, type Post } from '../types/post';

export const FEED_LIMIT = 50;

/** Union by _id (first copy wins), newest first, capped. Pure; exported for tests. */
export function mergePosts(...lists: ReadonlyArray<readonly Post[]>): Post[] {
  const seen = new Map<string, Post>();
  for (const list of lists) for (const post of list) if (!seen.has(post._id)) seen.set(post._id, post);
  return [...seen.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a._id < b._id ? 1 : -1)).slice(0, FEED_LIMIT);
}

/**
 * Sprint 1 delta feed: the REST snapshot is fetched once; afterwards only
 * Pusher `inserted` deltas are applied, each parsed with Zod and de-duplicated
 * by _id. The feed is never re-fetched as a whole.
 *
 * State holds only the live deltas; the visible feed is DERIVED from deltas +
 * snapshot. `initialPosts` may therefore arrive after mount (the socket is
 * subscribed before the snapshot request resolves, so no insert in between is
 * lost) without an effect that copies props into state.
 */
export function useSocialFeed(initialPosts: Post[]) {
  const [live, setLive] = useState<Post[]>([]);

  useEffect(() => {
    const lease = acquirePusher();
    if (!lease) return undefined;
    const channel = lease.pusher.subscribe('posts');
    channel.bind('inserted', (rawDoc: unknown) => {
      const parsed = PostSchema.safeParse(rawDoc);
      if (!parsed.success) return;
      const doc = parsed.data;
      setLive((prev) => (prev.some((p) => p._id === doc._id) ? prev : mergePosts([doc], prev)));
    });
    return () => {
      channel.unbind_all();
      lease.pusher.unsubscribe('posts');
      lease.release();
    };
  }, []);

  /** Adds the author's own post at once; the Pusher echo is then a duplicate and ignored. */
  const addPost = useCallback((post: Post) => {
    setLive((prev) => (prev.some((p) => p._id === post._id) ? prev : mergePosts([post], prev)));
  }, []);

  const posts = useMemo(() => mergePosts(live, initialPosts), [live, initialPosts]);
  return { posts, addPost };
}
