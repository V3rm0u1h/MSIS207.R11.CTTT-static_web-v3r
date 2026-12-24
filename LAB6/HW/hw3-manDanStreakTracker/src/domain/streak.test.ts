import { describe, expect, it } from 'vitest';
import { match, md } from '../test/matchFactory';
import { currentLosingStreak, longestLosingStreak, mergeMatch, recentForm, teamOutcomes } from './streak';

const TEAM = 'man-dan';

describe('losing streak: edge regressions', () => {
  it('is 0 with no matches, and 0 when only fixtures exist', () => {
    expect(currentLosingStreak([], TEAM)).toBe(0);
    expect(currentLosingStreak([md('L', { status: 'scheduled', homeGoals: null, awayGoals: null })], TEAM)).toBe(0);
  });

  it('counts consecutive defeats up to the latest result', () => {
    expect(currentLosingStreak([md('W'), md('L'), md('L'), md('L')], TEAM)).toBe(3);
  });

  it('a draw resets the streak, and so does a win', () => {
    expect(currentLosingStreak([md('L'), md('L'), md('D')], TEAM)).toBe(0);
    expect(currentLosingStreak([md('L'), md('D'), md('L')], TEAM)).toBe(1);
    expect(currentLosingStreak([md('L'), md('L'), md('W'), md('L')], TEAM)).toBe(1);
  });

  it('counts away defeats as defeats (score read from the right side)', () => {
    // Built in kickoff order: the factory hands out one day per call.
    const awayWin = match({ homeId: 'opp', awayId: TEAM, homeGoals: 0, awayGoals: 1 });
    const homeLoss = md('L');
    const awayLoss = match({ homeId: 'opp', awayId: TEAM, homeGoals: 3, awayGoals: 2 });
    expect(currentLosingStreak([awayWin, homeLoss, awayLoss], TEAM)).toBe(2);
    expect(teamOutcomes([awayWin], TEAM)).toEqual(['W']);
  });

  it('orders by kickoff instant, not by arrival order or ISO string', () => {
    const late = md('W', { kickoff: '2026-09-01T20:00:00+02:00' }); // 18:00Z
    const early = md('L', { kickoff: '2026-09-01T19:00:00Z' }); // 19:00Z: played AFTER `late`
    expect(currentLosingStreak([early, late], TEAM)).toBe(1);
    expect(currentLosingStreak([late, early], TEAM)).toBe(1);
  });

  it('ignores live, postponed and abandoned games', () => {
    const live = md('W', { status: 'live' });
    const postponed = md('W', { status: 'postponed', homeGoals: null, awayGoals: null });
    const abandoned = md('W', { status: 'abandoned' });
    expect(currentLosingStreak([md('L'), md('L'), live, postponed, abandoned], TEAM)).toBe(2);
  });

  it('ignores matches the team did not play', () => {
    expect(currentLosingStreak([md('L'), match({ homeId: 'a', awayId: 'b', homeGoals: 0, awayGoals: 4 })], TEAM)).toBe(1);
  });

  it('a duplicate delta does not count the same defeat twice', () => {
    const win = md('W');
    const loss = md('L');
    expect(currentLosingStreak([win, loss, loss, { ...loss }], TEAM)).toBe(1);
  });

  it('a corrected result (higher rev) replaces the original; a stale one does not', () => {
    const earlier = md('L');
    const original = md('L');
    const corrected = { ...original, homeGoals: 1, awayGoals: 1, rev: original.rev + 1 };
    expect(currentLosingStreak([earlier, original], TEAM)).toBe(2);
    expect(currentLosingStreak([earlier, original, corrected], TEAM)).toBe(0);
    expect(currentLosingStreak([earlier, corrected, original], TEAM)).toBe(0);
  });

  it('longest streak survives a later reset; form shows the last five oldest first', () => {
    const run = [md('L'), md('L'), md('L'), md('L'), md('W'), md('L'), md('D')];
    expect(longestLosingStreak(run, TEAM)).toBe(4);
    expect(currentLosingStreak(run, TEAM)).toBe(0);
    expect(recentForm(run, TEAM)).toEqual(['L', 'L', 'W', 'L', 'D']);
  });

  it('throws a TypeError on a finished match with no score instead of guessing', () => {
    expect(() => currentLosingStreak([md('L', { homeGoals: null })], TEAM)).toThrow(TypeError);
  });
});

describe('mergeMatch (delta)', () => {
  it('appends new, replaces only with a strictly higher rev, and keeps identity for no-ops', () => {
    const a = md('L');
    const list = [a];
    expect(mergeMatch(list, { ...a })).toBe(list);
    expect(mergeMatch(list, { ...a, rev: a.rev - 1, homeGoals: 5 })).toBe(list);
    const newer = { ...a, rev: a.rev + 1, homeGoals: 5 };
    expect(mergeMatch(list, newer)).toEqual([newer]);
    const b = md('W');
    expect(mergeMatch(list, b)).toEqual([a, b]);
  });
});
