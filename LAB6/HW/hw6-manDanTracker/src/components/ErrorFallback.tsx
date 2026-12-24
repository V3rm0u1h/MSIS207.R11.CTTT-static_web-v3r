export function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <main id="main" className="error-fallback">
      <h1>Something went wrong</h1>
      <p role="alert">The tracker hit an unexpected error. It has been reported.</p>
      <button type="button" onClick={onRetry}>
        Try again
      </button>
    </main>
  );
}
