// Deliberately broken fixture for the Sprint 3 audit (do not copy).
export function LikeBar({ onLike, onShare }: { onLike: () => void; onShare: () => void }) {
  return (
    <footer className="like-bar">
      <div className="like" onClick={onLike}>Like</div>
      <button type="button" onClick={onShare}>
        <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M0 0h16v16H0z" /></svg>
      </button>
      <span role="button">More</span>
      <a onClick={onShare}>Share link</a>
    </footer>
  );
}
