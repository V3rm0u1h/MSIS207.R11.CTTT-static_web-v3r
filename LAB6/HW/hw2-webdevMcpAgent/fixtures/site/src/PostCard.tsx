// Fixture component with planted accessibility defects (used by the QA agent tests).
export function PostCard({ caption, onLike }: { caption: string; onLike: () => void }) {
  return (
    <article>
      <p>{caption}</p>
      <button type="button" className="icon-like" onClick={onLike}>
        <svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6" /></svg>
      </button>
    </article>
  );
}
