import type { Outcome } from '../domain/streak';

export interface StreakCounterProps {
  teamName: string;
  streak: number;
  longest: number;
  form: readonly Outcome[];
}

const OUTCOME_LABEL: Record<Outcome, string> = { W: 'Win', D: 'Draw', L: 'Loss' };

function streakSentence(teamName: string, streak: number): string {
  if (streak === 0) return `${teamName} did not lose their last match.`;
  return `${teamName} have lost ${streak} ${streak === 1 ? 'match' : 'matches'} in a row.`;
}

export function StreakCounter({ teamName, streak, longest, form }: StreakCounterProps) {
  return (
    <section className="card streak" aria-labelledby="streak-heading">
      <h2 id="streak-heading">Consecutive losing streak</h2>
      <p className="streak-value">
        <data value={streak}>{streak}</data>
        <span className="unit">{streak === 1 ? 'defeat' : 'defeats'}</span>
      </p>
      {/* Polite live region: a new result is announced once, without stealing focus. */}
      <p role="status" aria-live="polite" className="streak-sentence">
        {streakSentence(teamName, streak)}
      </p>
      <p className="muted">Longest losing run this season: {longest}</p>
      <h3 className="form-heading">Last {form.length} results (oldest first)</h3>
      <ol className="form-guide">
        {form.map((outcome, i) => (
          <li key={`${i}-${outcome}`} className={`form-${outcome}`}>
            <abbr title={OUTCOME_LABEL[outcome]}>{outcome}</abbr>
          </li>
        ))}
      </ol>
    </section>
  );
}
