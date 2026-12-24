import { compareChronologically, outcomeFor, type Match } from '../domain/league';

const WORD = { W: 'Won', D: 'Drew', L: 'Lost' } as const;
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function ResultsList({ matches, team }: { matches: readonly Match[]; team: string }) {
  const mine = matches.filter((m) => m.home === team || m.away === team).sort((a, b) => compareChronologically(b, a));
  return (
    <section className="panel" aria-labelledby="results-heading">
      <h2 id="results-heading">{team} results, newest first</h2>
      <ol className="results" data-testid="results">
        {mine.map((m) => {
          const outcome = outcomeFor(m, team);
          const opponent = m.home === team ? m.away : m.home;
          const venue = m.home === team ? 'home' : 'away';
          return (
            <li key={m.id} className={outcome ? `result result-${outcome}` : 'result result-postponed'}>
              <time dateTime={m.date}>{dateLabel(m.date)}</time>{' '}
              {outcome === null ? (
                <>
                  <strong>Postponed</strong> vs {opponent} ({venue})
                </>
              ) : (
                <>
                  <strong>{WORD[outcome]}</strong> {m.home} {m.homeGoals}–{m.awayGoals} {m.away}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
