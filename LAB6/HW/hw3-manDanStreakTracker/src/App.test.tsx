import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { buildSeason } from './domain/season';
import { setPusherFactoryForTests } from './lib/realtime';
import { FakePusher } from './test/fakePusher';

const league = buildSeason();
const post = {
  _id: 'p1',
  authorUid: 'fan1',
  username: 'Loyal Fan',
  caption: 'Another 0-2',
  mediaUrl: 'https://cdn.example/evidence/fan1/1.png',
  createdAt: '2026-01-01T12:00:00.000Z',
};

function mockApi(routes: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (!(url in routes)) return new Response('{"error":"nope"}', { status: 404 });
    return new Response(JSON.stringify(routes[url]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setPusherFactoryForTests(() => null);
});

describe('App', () => {
  it('loads league + posts once each, then applies live result and post deltas without refetching', async () => {
    const fake = new FakePusher();
    setPusherFactoryForTests(() => fake.asPusher());
    const fetchMock = mockApi({ '/api/v2/league': league, '/api/v2/posts': [post] });
    render(<App />);
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(await screen.findByText('Another 0-2')).toBeInTheDocument();
    const before = Number(screen.getByRole('region', { name: 'Consecutive losing streak' }).querySelector('data')?.value);

    const next = league.matches.find((m) => m.matchday === 25 && (m.homeId === 'man-dan' || m.awayId === 'man-dan'));
    if (!next) throw new Error('fixture missing');
    const lost = { ...next, status: 'finished', homeGoals: next.homeId === 'man-dan' ? 0 : 3, awayGoals: next.homeId === 'man-dan' ? 3 : 0, rev: 1 };
    fake.emit('matches', 'result', lost);
    fake.emit('posts', 'inserted', { ...post, _id: 'p2', caption: 'Live reaction' });

    expect(await screen.findByText(`Man Dan FC have lost ${before + 1} matches in a row.`)).toBeInTheDocument();
    expect(await screen.findByText('Live reaction')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveAccessibleName(/after matchday 25/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows an alert (not a crash) when the league payload fails its schema', async () => {
    mockApi({ '/api/v2/league': { ...league, matches: [{ bogus: true }] }, '/api/v2/posts': [] });
    render(<App />);
    expect(await screen.findByText(/league table could not be loaded/)).toBeInTheDocument();
  });

  it('static mode renders the bundled fictional season with no network calls', () => {
    vi.stubEnv('VITE_DATA_SOURCE', 'static');
    const fetchMock = mockApi({});
    render(<App />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/static demo/)).toBeInTheDocument();
    expect(screen.getByText(/fictional demo data/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
