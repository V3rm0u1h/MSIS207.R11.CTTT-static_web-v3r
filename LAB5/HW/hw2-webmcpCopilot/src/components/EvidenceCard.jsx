import { Fragment, useId } from "react";
import { toSafeUrl } from "../utils/safeUrl";
import { describeTelemetry } from "../lib/telemetry";
import { STAGES } from "../context/appReducer";

const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.id, `Asia Stars 2026 · ${s.label}`]));
const asText = (value) => (typeof value === "string" ? value.trim() : "");

// One archived clip. Every value is rendered as text (no innerHTML) and the
// media link is restricted to http(s).
export default function EvidenceCard({ data }) {
    const titleId = useId();
    const title = asText(data?.title) || "Untitled clip";
    const mediaUrl = toSafeUrl(data?.videoUrl);
    const telemetry = describeTelemetry(data);

    const metadata = [
        ["Player", asText(data.playerTag)],
        ["Stage", STAGE_LABEL[data.stage] ?? ""],
        ...telemetry.map((m) => [m.label, `${m.value} (${m.statusText})`]),
        ["Signatures", String(data.endorsements)]
    ].filter(([, value]) => value !== "");

    return (
        <article className="evidence-card" aria-labelledby={titleId}>
            <header>
                <h3 id={titleId} className="evidence-card__title">{title}</h3>
                {data.isDemo !== false && <p className="evidence-card__badge">Stand-in media · sample telemetry</p>}
            </header>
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
                    <a className="evidence-card__link" href={mediaUrl} target="_blank" rel="noopener noreferrer">
                        Open media<span className="visually-hidden"> for {title} (opens in a new tab)</span>
                    </a>
                </footer>
            )}
        </article>
    );
}
