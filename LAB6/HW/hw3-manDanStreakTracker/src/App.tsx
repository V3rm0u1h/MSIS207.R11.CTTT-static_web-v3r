import { lazy, Suspense, useEffect, useState } from 'react';
import { Dashboard } from './components/Dashboard';
import { FanReactions } from './components/FanReactions';
import { buildSeason } from './domain/season';
import { useSocialFeed } from './hooks/useSocialFeed';
import { fetchLeague, fetchPosts } from './lib/api';
import { dataSource } from './lib/env';
import type { League } from './types/match';
import type { Post } from './types/post';

type Load<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'error' };
const NO_POSTS: Post[] = [];
const FanComposer = lazy(() => import('./components/FanComposer'));

export function App() {
  const isStatic = dataSource() === 'static';
  const [league, setLeague] = useState<Load<League>>(() => (isStatic ? { state: 'ready', value: buildSeason() } : { state: 'loading' }));
  const [snapshot, setSnapshot] = useState<Load<Post[]>>({ state: 'loading' });
  // Subscribed before the snapshot request below resolves, so no insert is lost in between.
  const { posts, addPost } = useSocialFeed(snapshot.state === 'ready' ? snapshot.value : NO_POSTS);

  useEffect(() => {
    if (isStatic) return undefined;
    const controller = new AbortController();
    fetchLeague(controller.signal).then(
      (value) => setLeague({ state: 'ready', value }),
      () => !controller.signal.aborted && setLeague({ state: 'error' }),
    );
    fetchPosts(controller.signal).then(
      (value) => setSnapshot({ state: 'ready', value }),
      () => !controller.signal.aborted && setSnapshot({ state: 'error' }),
    );
    return () => controller.abort();
  }, [isStatic]);

  return (
    <>
      <header className="site-header">
        <h1>Man Dan FC Streak Tracker</h1>
        <p className="muted">Live losing streak, relegation table and post-match fan reactions</p>
      </header>
      <main className="layout">
        {league.state === 'ready' ? <Dashboard league={league.value} /> : null}
        {/* Reserves the viewport while loading: nothing on screen moves when the dashboard arrives (CLS). */}
        {league.state === 'loading' ? (
          <p className="card loading-placeholder" role="status">
            Loading the table…
          </p>
        ) : null}
        {league.state === 'error' ? (
          <p className="card" role="alert">
            The league table could not be loaded. Try again in a moment.
          </p>
        ) : null}
        {league.state === 'loading' ? null : (
          <FanReactions
            posts={posts}
            status={isStatic ? 'offline' : snapshot.state}
            composer={
              isStatic ? null : (
                <Suspense fallback={<p className="muted">Loading sign-in…</p>}>
                  <FanComposer onPosted={addPost} />
                </Suspense>
              )
            }
          />
        )}
      </main>
      <footer className="site-footer">
        <p>Man Dan FC, its opponents and every score here are fictional demo data, not real results.</p>
      </footer>
    </>
  );
}
