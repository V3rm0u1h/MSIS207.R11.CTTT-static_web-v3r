export function Comment({ body }: { body: string }) {
  return (
    <div className="comment">
      <div className="comment-body" dangerouslySetInnerHTML={{ __html: body }} />
      <div className="meta">
        <div className="author">anon</div>
      </div>
    </div>
  );
}
