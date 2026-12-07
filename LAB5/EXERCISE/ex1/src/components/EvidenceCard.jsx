import { Fragment, useId } from "react";

// Renders one archived clip. Optional fields are shown only when present;
// nothing is invented to fill gaps. All values go through React text
// rendering (no innerHTML), and links are restricted to http(s).

const asText = (value) =>
    typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";

function toSafeUrl(value) {
    if (typeof value !== "string" || value.trim() === "") return null;
    try {
        const url = new URL(value, window.location.origin);
        return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch {
        return null;
    }
}

export default function EvidenceCard({ clip }) {
    const titleId = useId();
    const id = asText(clip?.clip_id);
    const title = asText(clip?.title) || "Untitled clip";
    const description = asText(clip?.description);
    const source = asText(clip?.source);
    const recordedAt = asText(clip?.recorded_at);
    const mediaUrl = toSafeUrl(clip?.media_url);

    const metadata = [
        ["Evidence ID", id],
        ["Source", source],
        ["Recorded", recordedAt]
    ].filter(([, value]) => value !== "");

    return (
        <article className="evidence-card" aria-labelledby={titleId}>
            <header>
                <h3 id={titleId} className="evidence-card__title">{title}</h3>
            </header>
            {description && <p className="evidence-card__description">{description}</p>}
            <dl className="evidence-card__meta">
                {metadata.map(([label, value]) => (
                    <Fragment key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </Fragment>
                ))}
            </dl>
            {mediaUrl && (
                <footer>
                    <a
                        className="evidence-card__link"
                        href={mediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Open media<span className="visually-hidden"> for {title} (opens in a new tab)</span>
                    </a>
                </footer>
            )}
        </article>
    );
}
