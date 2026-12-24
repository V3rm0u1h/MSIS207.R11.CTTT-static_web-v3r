import { useMemo, useReducer } from 'react';
import { ResultForm } from './components/ResultForm';
import { ResultsList } from './components/ResultsList';
import { StandingsTable } from './components/StandingsTable';
import { StreakPanel } from './components/StreakPanel';
import { computeStandings, summarise, type Match } from './domain/league';
import { DEMO_LEAGUE, type League } from './domain/seed';

type Action = { type: 'add'; match: Match } | { type: 'reset' };

function reducer(matches: Match[], action: Action, initial: Match[]): Match[] {
  switch (action.type) {
    case 'add':
      return [...matches, action.match];
    case 'reset':
      return initial;
  }
}

export interface AppProps {
  league?: League;
  monitoring?: boolean;
}

export function App({ league = DEMO_LEAGUE, monitoring = false }: AppProps) {
  const [matches, dispatch] = useReducer((state: Match[], action: Action) => reducer(state, action, league.matches), league.matches);
  const summary = useMemo(() => summarise(matches, league.teams, league.trackedTeam), [matches, league]);
  const table = useMemo(() => computeStandings(matches, league.teams), [matches, league.teams]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to tracker
      </a>
      <header className="masthead">
        <p className="eyebrow">{league.name}</p>
        <h1>Man Dan FC Losing-Streak Tracker</h1>
        <p className="notice">
          <strong>Fictional demo data.</strong> Every club, score and date here is invented for a coursework demo and describes no real league.
        </p>
      </header>
      <main id="main" tabIndex={-1}>
        <StreakPanel summary={summary} />
        <StandingsTable rows={table} trackedTeam={league.trackedTeam} />
        <ResultForm league={league} matches={matches} onAdd={(match) => dispatch({ type: 'add', match })} onReset={() => dispatch({ type: 'reset' })} />
        <ResultsList matches={matches} team={league.trackedTeam} />
      </main>
      <footer className="site-footer">
        <p>
          Error and Core Web Vitals monitoring: <strong>{monitoring ? 'on (Sentry)' : 'off (no DSN configured)'}</strong>. Targets: LCP under 2.5 s, INP under 200 ms, CLS under 0.1.
        </p>
      </footer>
    </>
  );
}
