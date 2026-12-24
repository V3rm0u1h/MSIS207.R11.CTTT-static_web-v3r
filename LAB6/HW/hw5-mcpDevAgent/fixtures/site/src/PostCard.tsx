// Fixture component with planted accessibility defects (used by the QA agent tests).
export function PostCard({ caption, onLike, onShare }: { caption: string; onLike: () => void; onShare: () => void }) {
  return (
    <article>
      <p>{caption}</p>
      <img src="/frame.png" width={320} height={180} />
      <button type="button" className="icon-like" onClick={onLike}>
        <svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6" /></svg>
      </button>
      <span className="share" role="button" tabIndex={0} onClick={onShare}>
        Share
      </span>
    </article>
  );
}
