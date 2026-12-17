import { formatSla, isoDuration } from "../hooks/useAppealSlaTimer.js";

/**
 * Presentational SLA readout. The countdown text itself is NOT a live region
 * (announcing every second would flood a screen reader); only the one-time
 * change to "window closed" is announced.
 */
export default function SlaCountdown({ remainingMs, expired, deadlineIso }) {
    if (typeof remainingMs !== "number" || !Number.isFinite(remainingMs) || remainingMs < 0) {
        throw new TypeError("SlaCountdown needs a non-negative remainingMs");
    }
    return (
        <section className="panel sla" aria-labelledby="sla-heading" data-expired={expired}>
            <h3 id="sla-heading">Appeal SLA</h3>
            <p className="sla__clock">
                <span className="sla__label">Time left to appeal: </span>
                <time dateTime={isoDuration(remainingMs)} data-testid="sla-remaining">
                    {formatSla(remainingMs)}
                </time>
            </p>
            <p role="status">{expired ? "SLA expired: the appeal window is closed." : ""}</p>
            <p className="sla__deadline">
                Deadline: <time dateTime={deadlineIso}>{deadlineIso.replace("T", " ").replace(/\.\d+Z$|Z$/, " UTC")}</time>
            </p>
        </section>
    );
}
