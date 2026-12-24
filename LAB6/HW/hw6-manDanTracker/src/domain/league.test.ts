import { describe, expect, it } from 'vitest';
import {
  computeStandings,
  currentLosingStreak,
  formGuide,
  isIsoDate,
  longestLosingStreak,
  MatchValidationError,
  ordinal,
  outcomeFor,
  parseMatch,
  summarise,
  type Match,
} from './league';
import { DEMO_LEAGUE, loadLeague } from './seed';

const TEAMS = ['Man Dan FC', 'A', 'B', 'C'];
let seq = 0;
/** Man Dan FC result on a date: goals for / against; `null` = postponed. */
function md(date: string, gf: number | null, ga: number | null, opponent = 'A', home = true): Match {
  seq += 1;
  const played = gf !== null && ga !== null;
  return parseMatch(
    {
      id: `t${seq}`,
      matchday: seq,
      date,
      home: home ? 'Man Dan FC' : opponent,
      away: home ? opponent : 'Man Dan FC',
      status: played ? 'played' : 'postponed',
      homeGoals: played ? (home ? gf : ga) : null,
      awayGoals: played ? (home ? ga : gf) : null,
    },
    TEAMS,
  );
}
const MD = 'Man Dan FC';

describe('losing streak edges', () => {
  it('no matches → 0, and a team with only wins → 0', () => {
    expect(currentLosingStreak([], MD)).toBe(0);
    expect(currentLosingStreak([md('2026-01-01', 2, 0)], MD)).toBe(0);
  });

  it('counts consecutive losses back from the latest match', () => {
    const ms = [md('2026-01-01', 1, 0), md('2026-01-08', 0, 1), md('2026-01-15', 1, 3), md('2026-01-22', 0, 2)];
    expect(currentLosingStreak(ms, MD)).toBe(3);
  });

  it('a draw ends the streak exactly like a win does', () => {
    const ms = [md('2026-01-01', 0, 1), md('2026-01-08', 0, 1), md('2026-01-15', 2, 2)];
    expect(currentLosingStreak(ms, MD)).toBe(0);
    expect(longestLosingStreak(ms, MD)).toBe(2);
  });

  it('a 0-0 draw also ends it (no goals is not a loss)', () => {
    expect(currentLosingStreak([md('2026-01-01', 0, 1), md('2026-01-08', 0, 0)], MD)).toBe(0);
  });

  it('a postponed match neither extends nor breaks the streak', () => {
    const ms = [md('2026-01-01', 0, 1), md('2026-01-08', null, null), md('2026-01-15', 0, 1)];
    expect(currentLosingStreak(ms, MD)).toBe(2);
  });

  it('entry order does not matter: an older win entered last keeps the current streak', () => {
    const recentLosses = [md('2026-02-01', 0, 1), md('2026-02-08', 0, 2)];
    const olderWin = md('2026-01-01', 3, 0);
    expect(currentLosingStreak([...recentLosses, olderWin], MD)).toBe(2);
  });

  it('same-day matches are ordered by matchday', () => {
    const a = parseMatch({ id: 'x2', matchday: 2, date: '2026-03-01', home: MD, away: 'A', status: 'played', homeGoals: 0, awayGoals: 1 }, TEAMS);
    const b = parseMatch({ id: 'x1', matchday: 1, date: '2026-03-01', home: MD, away: 'B', status: 'played', homeGoals: 2, awayGoals: 1 }, TEAMS);
    expect(currentLosingStreak([a, b], MD)).toBe(1); // matchday 2 (loss) is the latest
  });

  it('away losses count, and other teams’ matches are ignored', () => {
    const other = parseMatch({ id: 'o', matchday: 9, date: '2026-04-30', home: 'B', away: 'C', status: 'played', homeGoals: 5, awayGoals: 0 }, TEAMS);
    const ms = [md('2026-04-01', 0, 1, 'B', false), md('2026-04-08', 1, 4, 'C', false), other];
    expect(currentLosingStreak(ms, MD)).toBe(2);
    expect(outcomeFor(other, MD)).toBeNull();
  });

  it('longest streak survives a recovery; form guide is oldest → newest, last five', () => {
    const ms = [0, 0, 0, 0, 1, 0].map((w, i) => md(`2026-05-0${i + 1}`, w ? 2 : 0, w ? 0 : 1));
    expect(longestLosingStreak(ms, MD)).toBe(4);
    expect(currentLosingStreak(ms, MD)).toBe(1);
    expect(formGuide(ms, MD)).toEqual(['L', 'L', 'L', 'W', 'L']);
  });
});

describe('standings and the 2nd-from-bottom place', () => {
  const m = (id: string, home: string, away: string, hg: number, ag: number, day = 1) =>
    parseMatch({ id, matchday: day, date: `2026-06-${String(day).padStart(2, '0')}`, home, away, status: 'played', homeGoals: hg, awayGoals: ag }, TEAMS);

  it('3 points a win, 1 a draw; ties broken by goal difference, goals scored, then name', () => {
    const table = computeStandings([m('1', 'A', 'B', 2, 0), m('2', 'C', MD, 1, 1), m('3', 'B', 'C', 3, 3, 2)], TEAMS);
    expect(table.map((r) => [r.position, r.team, r.points, r.goalDifference])).toEqual([
      [1, 'A', 3, 2],
      [2, 'C', 2, 0],
      [3, 'Man Dan FC', 1, 0],
      [4, 'B', 1, -2],
    ]);
  });

  it('level on points with the bottom club: goal difference decides who is 2nd from bottom', () => {
    // B 6 pts, A 2 pts, Man Dan FC 1 pt (GD -1), C 1 pt (GD -3)
    const ms = [m('1', MD, 'B', 0, 1), m('2', 'C', 'B', 0, 3, 2), m('3', 'A', MD, 1, 1, 3), m('4', 'C', 'A', 1, 1, 4)];
    const s = summarise(ms, TEAMS, MD);
    expect(s).toMatchObject({ points: 1, position: 3, place: 'second-from-bottom', isSecondFromBottom: true, pointsAboveBottom: 0 });
    // A 0-3 defeat drops Man Dan FC to GD -4: still 1 pt, now below C on goal difference.
    const t = summarise([...ms, m('5', 'A', MD, 3, 0, 5)], TEAMS, MD);
    expect(t).toMatchObject({ points: 1, position: 4, place: 'bottom', isSecondFromBottom: false });
  });

  it('bottom is not 2nd from bottom, and a two-team league still has a 2nd from bottom', () => {
    const two = ['Man Dan FC', 'A'];
    const ms = [parseMatch({ id: 'q', matchday: 1, date: '2026-07-01', home: 'A', away: MD, status: 'played', homeGoals: 0, awayGoals: 1 }, two)];
    expect(summarise(ms, two, MD).place).toBe('second-from-bottom');
    expect(summarise(ms, two, 'A').place).toBe('bottom');
  });

  it('postponed matches never count in the table', () => {
    const table = computeStandings([md('2026-08-01', null, null)], TEAMS);
    expect(table.every((r) => r.played === 0 && r.points === 0)).toBe(true);
  });
});

describe('demo league (fictional seed data)', () => {
  it('loads through the typeguards: Man Dan FC is 9th of 10, on a 3-match losing streak, longest 5', () => {
    const s = summarise(DEMO_LEAGUE.matches, DEMO_LEAGUE.teams, DEMO_LEAGUE.trackedTeam);
    expect(s).toMatchObject({ position: 9, teamCount: 10, place: 'second-from-bottom', currentStreak: 3, longestStreak: 5, points: 3, pointsAboveBottom: 2, pointsToClimb: 6 });
    expect(s.form).toEqual(['L', 'W', 'L', 'L', 'L']);
  });

  it('rejects malformed seed data instead of rendering it', () => {
    expect(() => loadLeague({ league: 'x', trackedTeam: 'A', teams: ['A', 'A'], matches: [] })).toThrow(/unique/);
    expect(() => loadLeague({ league: 'x', trackedTeam: 'Z', teams: ['A', 'B'], matches: [] })).toThrow(/tracked team/);
    const dup = { id: 'd', matchday: 1, date: '2026-01-01', home: 'A', away: 'B', status: 'played', homeGoals: 1, awayGoals: 0 };
    expect(() => loadLeague({ league: 'x', trackedTeam: 'A', teams: ['A', 'B'], matches: [dup, dup] })).toThrow(/Duplicate/);
  });
});

describe('parseMatch typeguards (Project rule 2)', () => {
  const base = { id: 'p', matchday: 1, date: '2026-01-31', home: MD, away: 'A', status: 'played', homeGoals: 1, awayGoals: 0 };
  it.each([
    [{ ...base, date: '2026-02-30' }, 'date'],
    [{ ...base, date: '31/01/2026' }, 'date'],
    [{ ...base, home: 'Nobody FC' }, 'home'],
    [{ ...base, away: MD }, 'away'],
    [{ ...base, homeGoals: -1 }, 'homeGoals'],
    [{ ...base, awayGoals: 1.5 }, 'awayGoals'],
    [{ ...base, homeGoals: '2' }, 'homeGoals'],
    [{ ...base, status: 'abandoned' }, 'status'],
    [{ ...base, status: 'postponed' }, 'homeGoals'],
    [{ ...base, matchday: 0 }, 'matchday'],
    [null, 'match'],
    [[], 'match'],
  ])('rejects %j (field %s)', (input, field) => {
    expect(() => parseMatch(input, TEAMS)).toThrow(MatchValidationError);
    try {
      parseMatch(input, TEAMS);
    } catch (error) {
      expect((error as MatchValidationError).field).toBe(field);
    }
  });

  it('accepts a postponed match without a score', () => {
    expect(parseMatch({ ...base, status: 'postponed', homeGoals: null, awayGoals: null }, TEAMS)).toMatchObject({ status: 'postponed', homeGoals: null });
  });

  it('isIsoDate checks real calendar dates; ordinal handles 11th–13th', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect([1, 2, 3, 4, 9, 11, 12, 13, 21, 22, 23, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '9th', '11th', '12th', '13th', '21st', '22nd', '23rd', '111th']);
  });
});
