import { describe, expect, it } from 'vitest';
import type { Team } from '../types/match';
import { LeagueSchema } from '../types/match';
import { match } from '../test/matchFactory';
import { buildSeason, FOCUS_TEAM_ID, PLAYED_MATCHDAYS } from './season';
import { computeTable, relegationSnapshot } from './standings';
import { currentLosingStreak } from './streak';

const team = (id: string, name = id.toUpperCase()): Team => ({ id, name, short: name.slice(0, 3).padEnd(3, 'X') });
const TEAMS = ['aa', 'bb', 'cc', 'dd', 'ee'].map((id) => team(id));

describe('computeTable', () => {
  it('3 points a win, 1 a draw; ties by goal difference, goals scored, then name', () => {
    const table = computeTable(TEAMS, [
      match({ homeId: 'aa', awayId: 'bb', homeGoals: 1, awayGoals: 0 }),
      match({ homeId: 'cc', awayId: 'dd', homeGoals: 3, awayGoals: 2 }),
      match({ homeId: 'ee', awayId: 'bb', homeGoals: 2, awayGoals: 2 }),
    ]);
    expect(table.map((r) => [r.team.id, r.points, r.goalDifference])).toEqual([
      ['cc', 3, 1], // same pts + GD as aa, more goals scored
      ['aa', 3, 1],
      ['ee', 1, 0],
      ['bb', 1, -1],
      ['dd', 0, -1],
    ]);
    expect(table.map((r) => r.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it('alphabetical tie-break keeps the order total for identical records', () => {
    expect(computeTable([team('zz', 'Zeta'), team('yy', 'Alpha')], []).map((r) => r.team.name)).toEqual(['Alpha', 'Zeta']);
  });

  it('a duplicated or corrected result is counted once, with its latest score', () => {
    const m = match({ homeId: 'aa', awayId: 'bb', homeGoals: 0, awayGoals: 1 });
    const fixed = { ...m, homeGoals: 2, rev: m.rev + 1 };
    const [first] = computeTable(TEAMS, [m, m, fixed]);
    expect(first?.team.id).toBe('aa');
    expect(first?.played).toBe(1);
  });

  it('rejects results for teams outside the league', () => {
    expect(() => computeTable(TEAMS, [match({ homeId: 'aa', awayId: 'zz' })])).toThrow(TypeError);
  });
});

describe('relegationSnapshot', () => {
  it('reports movement since the previous matchday and the gap to safety', () => {
    // Matchday 1: dd beats ee. Matchday 2: ee beats aa 5-0 and jumps above dd.
    const snap = relegationSnapshot(
      TEAMS,
      [
        match({ matchday: 1, homeId: 'dd', awayId: 'ee', homeGoals: 1, awayGoals: 0 }),
        match({ matchday: 1, homeId: 'bb', awayId: 'cc', homeGoals: 1, awayGoals: 1 }),
        match({ matchday: 2, homeId: 'ee', awayId: 'aa', homeGoals: 5, awayGoals: 0 }),
      ],
      'aa',
      2,
    );
    expect(snap.latestMatchday).toBe(2);
    expect(snap.focus.position).toBe(5);
    expect(snap.movement).toBe(-1); // 4th after matchday 1 (dd, bb, cc ahead), bottom now
    expect(snap.secondFromBottom.team.id).toBe('cc');
    expect(snap.inRelegationZone).toBe(true);
    expect(snap.safetyLine.position).toBe(3);
    expect(snap.pointsFromSafety).toBe(snap.safetyLine.points - snap.focus.points);
  });

  it('is safe (0 points from safety) outside the bottom slots', () => {
    const snap = relegationSnapshot(TEAMS, [match({ homeId: 'aa', awayId: 'bb', homeGoals: 3, awayGoals: 0 })], 'aa', 2);
    expect(snap.inRelegationZone).toBe(false);
    expect(snap.pointsFromSafety).toBe(0);
  });

  it('refuses an unknown focus team or a league smaller than the drop zone', () => {
    expect(() => relegationSnapshot(TEAMS, [], 'zz', 2)).toThrow(TypeError);
    expect(() => relegationSnapshot(TEAMS.slice(0, 3), [], 'aa', 2)).toThrow(TypeError);
  });
});

describe('demo season (fictional, deterministic)', () => {
  const league = buildSeason();
  it('passes the League schema and is the same on every build', () => {
    expect(LeagueSchema.safeParse(league).success).toBe(true);
    expect(buildSeason()).toEqual(league);
    expect(league.matches).toHaveLength(380);
    expect(new Set(league.matches.map((m) => m._id)).size).toBe(380);
  });

  it('puts Man Dan FC second from bottom on a losing run', () => {
    const snap = relegationSnapshot(league.teams, league.matches, FOCUS_TEAM_ID, league.relegationSlots);
    expect(snap.latestMatchday).toBe(PLAYED_MATCHDAYS);
    expect(snap.focus.position).toBe(19);
    expect(snap.secondFromBottom.team.id).toBe(FOCUS_TEAM_ID);
    expect(currentLosingStreak(league.matches, FOCUS_TEAM_ID)).toBeGreaterThanOrEqual(6);
  });
});
