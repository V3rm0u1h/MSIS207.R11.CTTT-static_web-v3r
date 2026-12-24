import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildSeason } from '../domain/season';
import { relegationSnapshot } from '../domain/standings';
import { md } from '../test/matchFactory';
import { FanReactions } from './FanReactions';
import { LeagueTable } from './LeagueTable';
import { RelegationPanel } from './RelegationPanel';
import { StreakCounter } from './StreakCounter';

describe('StreakCounter', () => {
  it('shows the number, a polite live sentence and a text form guide (not colour only)', () => {
    render(<StreakCounter teamName="Man Dan FC" streak={3} longest={5} form={['W', 'L', 'L', 'L']} />);
    expect(screen.getByRole('heading', { name: 'Consecutive losing streak' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Man Dan FC have lost 3 matches in a row.');
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['W', 'L', 'L', 'L']);
    expect(screen.getAllByTitle('Loss')).toHaveLength(3);
  });

  it('uses the singular and the reset sentence correctly', () => {
    const { rerender } = render(<StreakCounter teamName="Man Dan FC" streak={1} longest={1} form={['L']} />);
    expect(screen.getByRole('status')).toHaveTextContent('lost 1 match in a row');
    rerender(<StreakCounter teamName="Man Dan FC" streak={0} longest={1} form={['L', 'D']} />);
    expect(screen.getByRole('status')).toHaveTextContent('did not lose their last match');
  });
});

describe('RelegationPanel + LeagueTable on the demo season', () => {
  const league = buildSeason();
  const snap = relegationSnapshot(league.teams, league.matches, league.focusTeamId, league.relegationSlots);

  it('states the position, the 2nd-from-bottom badge, movement and the gap to safety in words', () => {
    render(<RelegationPanel snapshot={snap} />);
    const panel = screen.getByRole('region', { name: 'Relegation watch' });
    expect(panel).toHaveTextContent('19th of 20');
    expect(panel).toHaveTextContent('2nd from bottom');
    expect(panel).toHaveTextContent(`${snap.pointsFromSafety} points from safety`);
    expect(panel).toHaveTextContent(/No change since matchday 23|(Up|Down) \d+ places? since matchday 23/);
  });

  it('is a real table: caption, column and row headers, focus row marked, drop zone named for screen readers', () => {
    render(<LeagueTable rows={snap.table} focusTeamId="man-dan" relegationSlots={3} matchday={snap.latestMatchday} season={league.season} />);
    const table = screen.getByRole('table', { name: /Standings after matchday 24/ });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(8);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(20);
    const focus = rows.find((r) => r.getAttribute('aria-current') === 'true');
    expect(within(focus as HTMLElement).getByRole('rowheader')).toHaveTextContent('Man Dan FC (relegation zone)');
    expect(rows.filter((r) => r.textContent.includes('(relegation zone)'))).toHaveLength(3);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent.replace(' (relegation zone)', ''))).toEqual(snap.table.map((t) => t.team.name));
  });

  it('a single defeat shows "Down" movement against the previous matchday', () => {
    const teams = league.teams.slice(0, 6);
    const matches = [md('W', { matchday: 1, awayId: teams[1]!.id }), md('L', { matchday: 2, homeId: teams[2]!.id, awayId: 'man-dan', homeGoals: 4, awayGoals: 0 })];
    const s = relegationSnapshot(teams, matches, 'man-dan', 2);
    render(<RelegationPanel snapshot={s} />);
    expect(screen.getByRole('region', { name: 'Relegation watch' })).toHaveTextContent(/Down \d place/);
  });
});

describe('FanReactions', () => {
  const post = {
    _id: 'p1',
    authorUid: 'fan1',
    username: '<img src=x onerror=alert(1)>',
    caption: '<script>alert("xss")</script> 0-3 again',
    mediaUrl: 'https://cdn.example/evidence/fan1/1.png',
    createdAt: '2026-01-01T12:00:00.000Z',
  };

  it('renders user text as text (XSS payload stays inert) with lazy, sized images and alt text', () => {
    const { container } = render(<FanReactions posts={[post]} status="ready" />);
    expect(screen.getByText('<script>alert("xss")</script> 0-3 again')).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('alt', `Photo posted by ${post.username}`);
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('width');
    expect(screen.getByRole('article', { name: post.username })).toBeInTheDocument();
  });

  it('has empty, error and offline states', () => {
    const { rerender } = render(<FanReactions posts={[]} status="ready" />);
    expect(screen.getByText(/No reactions yet/)).toBeInTheDocument();
    rerender(<FanReactions posts={[]} status="error" />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    rerender(<FanReactions posts={[]} status="offline" />);
    expect(screen.getByText(/static demo/)).toBeInTheDocument();
  });
});
