import { ordinal, type Outcome, type TrackerSummary } from '../domain/league';

const OUTCOME_WORD: Record<Outcome, string> = { W: 'Win', D: 'Draw', L: 'Loss' };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 'es'}`;

export function streakSentence(s: TrackerSummary): string {
  return s.currentStreak === 0 ? `${s.team} is not on a losing streak.` : `${s.team} has lost ${plural(s.currentStreak, 'match')} in a row.`;
}

export function placeSentence(s: TrackerSummary): string {
  const where = `${ordinal(s.position)} of ${s.teamCount}`;
  if (s.place === 'bottom') return `Bottom of the table (${where}).`;
  if (s.place === 'second-from-bottom') return `2nd from bottom (${where}), ${s.pointsAboveBottom} ${s.pointsAboveBottom === 1 ? 'point' : 'points'} above the bottom club.`;
  return `Out of the bottom two (${where}).`;
}

export function StreakPanel({ summary }: { summary: TrackerSummary }) {
  return (
    <section className="panel streak" aria-labelledby="streak-heading">
      <h2 id="streak-heading">Losing streak</h2>
      <p className="streak-count">
        <strong data-testid="current-streak">{summary.currentStreak}</strong>
        <span> consecutive {summary.currentStreak === 1 ? 'loss' : 'losses'}</span>
      </p>
      {/* One polite live region: the result of "Add result" is announced without moving focus. */}
      <p role="status" className="streak-status" data-testid="streak-status">
        {streakSentence(summary)} {placeSentence(summary)}
      </p>
      <dl className="facts">
        <dt>Longest losing streak this season</dt>
        <dd data-testid="longest-streak">{plural(summary.longestStreak, 'match')}</dd>
        <dt>Table position</dt>
        <dd data-testid="table-place" data-place={summary.place}>
          {summary.isSecondFromBottom ? <mark className="badge">2nd from bottom</mark> : summary.place === 'bottom' ? <mark className="badge badge-bottom">Bottom</mark> : 'Safe from the bottom two'}{' '}
          ({ordinal(summary.position)} of {summary.teamCount}, {summary.points} pts)
        </dd>
        <dt>Points to climb one place</dt>
        <dd>{summary.pointsToClimb}</dd>
      </dl>
      <h3 id="form-heading">Form, last five (oldest first)</h3>
      {summary.form.length === 0 ? (
        <p>No matches played yet.</p>
      ) : (
        <ol className="form-guide" aria-labelledby="form-heading" data-testid="form-guide">
          {summary.form.map((o, i) => (
            <li key={`${i}-${o}`} className={`form-${o}`}>
              <abbr title={OUTCOME_WORD[o]}>{o}</abbr>
              <span className="visually-hidden"> ({OUTCOME_WORD[o]})</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
