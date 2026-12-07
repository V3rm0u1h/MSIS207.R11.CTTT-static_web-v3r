import { memo, useId } from "react";
import { toSafeUrl } from "../utils/safeUrl";

const asText = (value) => (typeof value === "string" ? value.trim() : "");

// One full-viewport reel. Presentation only: no autoplay logic in this commit,
// the viewer starts playback with the native controls.
function ReelCard({ clip, index, total }) {
    const captionId = useId();
    const src = toSafeUrl(clip?.media_url);
    const title = asText(clip?.title) || "Untitled clip";
    const description = asText(clip?.description);
    const source = asText(clip?.source);

    return (
        <article
            className="reel-card"
            aria-labelledby={`${captionId}-title`}
            aria-describedby={description ? `${captionId}-desc` : undefined}
        >
            {src ? (
                <video
                    className="reel-card__video"
                    src={src}
                    preload="metadata"
                    muted
                    loop
                    playsInline
                    controls
                    aria-labelledby={`${captionId}-title`}
                />
            ) : (
                <p className="reel-card__unavailable">Media unavailable for this clip.</p>
            )}
            <header className="reel-card__caption">
                <p className="reel-card__position">
                    Reel {index + 1} of {total}
                </p>
                <h2 id={`${captionId}-title`} className="reel-card__title">{title}</h2>
                {description && <p id={`${captionId}-desc`}>{description}</p>}
                {source && <p className="reel-card__source">Source: {source}</p>}
            </header>
        </article>
    );
}

export default memo(ReelCard);
