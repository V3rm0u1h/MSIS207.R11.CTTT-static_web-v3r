import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPusherFactoryForTests } from '../lib/realtime';
import { FakePusher } from '../test/fakePusher';
import { md } from '../test/matchFactory';
import type { Post } from '../types/post';
import { mergePosts, useSocialFeed, FEED_LIMIT } from './useSocialFeed';
import { useMatchFeed } from './useMatchFeed';

const post = (id: string, minute: number, over: Partial<Post> = {}): Post => ({
  _id: id,
  authorUid: 'fan1',
  username: 'Fan',
  caption: `caption ${id}`,
  mediaUrl: `https://cdn.example/evidence/fan1/${id}.png`,
  createdAt: new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString(),
  ...over,
});

let fake: FakePusher;
let created = 0;
beforeEach(() => {
  fake = new FakePusher();
  created = 0;
  setPusherFactoryForTests(() => {
    created += 1;
    return fake.asPusher();
  });
});
afterEach(() => setPusherFactoryForTests(() => null));

describe('useSocialFeed (Sprint 1 delta feed)', () => {
  it('applies a valid delta once: a duplicate _id is ignored', () => {
    const { result } = renderHook(() => useSocialFeed([post('a', 1)]));
    act(() => fake.emit('posts', 'inserted', post('b', 2)));
    act(() => fake.emit('posts', 'inserted', post('b', 2, { caption: 'dup' })));
    expect(result.current.posts.map((p) => p._id)).toEqual(['b', 'a']);
    expect(result.current.posts[0]?.caption).toBe('caption b');
  });

  it('drops deltas that fail the Zod schema (missing fields, bad URL, bad date, wrong type)', () => {
    const { result } = renderHook(() => useSocialFeed([]));
    for (const bad of [{ _id: 'x' }, post('y', 1, { mediaUrl: 'not a url' }), { ...post('z', 1), createdAt: 'yesterday' }, 'string', null]) {
      act(() => fake.emit('posts', 'inserted', bad));
    }
    expect(result.current.posts).toEqual([]);
  });

  it('merges a snapshot that arrives after live deltas, without duplicates, newest first', () => {
    const { result, rerender } = renderHook(({ initial }: { initial: Post[] }) => useSocialFeed(initial), { initialProps: { initial: [] as Post[] } });
    act(() => fake.emit('posts', 'inserted', post('live', 9)));
    rerender({ initial: [post('live', 9), post('old', 1)] });
    expect(result.current.posts.map((p) => p._id)).toEqual(['live', 'old']);
  });

  it('addPost shows the author\u2019s own post at once and ignores its Pusher echo', () => {
    const { result } = renderHook(() => useSocialFeed([]));
    act(() => result.current.addPost(post('mine', 3)));
    act(() => fake.emit('posts', 'inserted', post('mine', 3)));
    expect(result.current.posts.map((p) => p._id)).toEqual(['mine']);
  });

  it('cleans up: unbind_all, unsubscribe and disconnect on unmount (StrictMode leaves one listener)', () => {
    vi.useFakeTimers();
    // reactStrictMode (not a <StrictMode> wrapper, which does not replay effects here) runs mount -> unmount -> mount.
    const { unmount } = renderHook(() => useSocialFeed([]), { reactStrictMode: true });
    expect(fake.calls.filter((c) => c === 'subscribe:posts')).toHaveLength(2);
    expect(fake.listeners('posts', 'inserted')).toBe(1);
    vi.runAllTimers();
    // StrictMode's synthetic unmount/remount reused the socket instead of closing it mid-handshake.
    expect(fake.calls).not.toContain('disconnect');
    expect(created).toBe(1);
    unmount();
    vi.runAllTimers();
    vi.useRealTimers();
    expect(fake.calls.slice(-3)).toEqual(['unbind_all:posts', 'unsubscribe:posts', 'disconnect']);
    expect(fake.listeners('posts', 'inserted')).toBe(0);
  });

  it('an inline snapshot array settles instead of re-rendering forever (regression: worker OOM)', () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useSocialFeed([post('a', 1), post('b', 2)]);
    });
    expect(result.current.posts.map((p) => p._id)).toEqual(['b', 'a']);
    expect(renders).toBeLessThan(6);
  });

  it('works without realtime configured (no socket, snapshot only)', () => {
    setPusherFactoryForTests(() => null);
    const { result } = renderHook(() => useSocialFeed([post('a', 1)]));
    expect(result.current.posts).toHaveLength(1);
  });

  it('mergePosts caps the feed', () => {
    const many = Array.from({ length: FEED_LIMIT + 5 }, (_, i) => post(`p${i}`, i));
    expect(mergePosts(many)).toHaveLength(FEED_LIMIT);
    expect(mergePosts(many)[0]?._id).toBe(`p${FEED_LIMIT + 4}`);
  });
});

describe('useMatchFeed + shared socket', () => {
  it('merges result deltas by rev: stale and invalid deltas are ignored', () => {
    const loss = md('L');
    const { result } = renderHook(() => useMatchFeed([loss]));
    const corrected = { ...loss, homeGoals: 1, awayGoals: 1, rev: loss.rev + 1 };
    act(() => fake.emit('matches', 'result', corrected));
    act(() => fake.emit('matches', 'result', loss)); // late duplicate of the old result
    act(() => fake.emit('matches', 'result', { ...corrected, rev: 9, homeId: corrected.awayId })); // plays itself: invalid
    expect(result.current).toEqual([corrected]);
  });

  it('feed and match hooks share one socket, disconnected only when both unmount', () => {
    vi.useFakeTimers();
    const feed = renderHook(() => useSocialFeed([]));
    const results = renderHook(() => useMatchFeed([]));
    expect(created).toBe(1);
    feed.unmount();
    vi.runAllTimers();
    expect(fake.calls).not.toContain('disconnect');
    results.unmount();
    vi.runAllTimers();
    vi.useRealTimers();
    expect(fake.calls.filter((c) => c === 'disconnect')).toHaveLength(1);
  });
});
