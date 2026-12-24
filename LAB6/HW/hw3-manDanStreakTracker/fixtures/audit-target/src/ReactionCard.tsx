// Deliberate WCAG defect for the QA agent tests: the image has no alt text.
export function ReactionCard({ src, caption }: { src: string; caption: string }) {
  return (
    <figure>
      <img src={src} />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
