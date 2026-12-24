import { useMemo } from 'react';
import { relegationSnapshot } from '../domain/standings';
import { currentLosingStreak, longestLosingStreak, recentForm } from '../domain/streak';
import { useMatchFeed } from '../hooks/useMatchFeed';
import type { League } from '../types/match';
import { LeagueTable } from './LeagueTable';
import { RelegationPanel } from './RelegationPanel';
import { StreakCounter } from './StreakCounter';

export interface DashboardProps {
  league: League;
}

export function Dashboard({ league }: DashboardProps) {
  const matches = useMatchFeed(league.matches);
  const { focusTeamId, teams, relegationSlots } = league;
  const view = useMemo(
    () => ({
      snapshot: relegationSnapshot(teams, matches, focusTeamId, relegationSlots),
      streak: currentLosingStreak(matches, focusTeamId),
      longest: longestLosingStreak(matches, focusTeamId),
      form: recentForm(matches, focusTeamId),
    }),
    [matches, teams, focusTeamId, relegationSlots],
  );
  return (
    <>
      <StreakCounter teamName={view.snapshot.focus.team.name} streak={view.streak} longest={view.longest} form={view.form} />
      <RelegationPanel snapshot={view.snapshot} />
      <LeagueTable rows={view.snapshot.table} focusTeamId={focusTeamId} relegationSlots={relegationSlots} matchday={view.snapshot.latestMatchday} season={league.season} />
    </>
  );
}
