export function ReactionBar({ count, label, onReact }: { count: number; label: string; onReact: () => void }) {
  return (
    <footer>
      <button type="button" onClick={onReact} aria-pressed={false}>
        Verify <span aria-hidden="true">✔</span>
      </button>
      <button type="button" aria-label={`Share ${label}`} onClick={onReact}>
        <svg aria-hidden="true" viewBox="0 0 16 16" />
      </button>
      <button type="button" onClick={onReact}>{label}</button>
      <output aria-live="polite">{count}</output>
    </footer>
  );
}
