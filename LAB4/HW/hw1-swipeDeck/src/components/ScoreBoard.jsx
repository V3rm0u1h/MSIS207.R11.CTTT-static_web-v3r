import { useId } from "react";
import { formatNumber, LOST_CHANCE_PENALTY, WISE_EXIT_BONUS } from "../deck/score.js";

/**
 * Read-only view of the derived metrics. It receives the result of
 * deriveScore() and stores nothing itself.
 */
export default function ScoreBoard({ metrics, remaining }) {
    if (metrics === null || typeof metrics !== "object" || typeof metrics.score !== "number") {
        throw new TypeError("ScoreBoard needs the metrics object from deriveScore()");
    }
    if (typeof remaining !== "number" || !Number.isInteger(remaining) || remaining < 0) {
        throw new TypeError("ScoreBoard needs a non-negative integer `remaining`");
    }
    const titleId = useId();
    const rows = [
        ["Score", formatNumber(metrics.score), "score"],
        ["Cards left", String(remaining), "remaining"],
        ["Swiped", String(metrics.swiped), "swiped"],
        ["Cố thêm (kept)", String(metrics.kept), "kept"],
        ["Dừng lại (released)", String(metrics.released), "released"],
        ["Wise exits (red flags released)", String(metrics.wiseExits), "wise-exits"],
        ["Wasted effort on red flags", formatNumber(metrics.wastedEffort), "wasted-effort"],
        ["My impact (kept cards)", formatNumber(metrics.myImpact), "my-impact"],
        ["Rival impact (kept cards)", formatNumber(metrics.rivalImpact), "rival-impact"]
    ];

    return (
        <section className="panel scoreboard" aria-labelledby={titleId}>
            <h2 id={titleId}>Asymmetric score</h2>
            <dl>
                {rows.map(([label, value, key]) => (
                    <ScoreRow key={key} label={label} value={value} metric={key} />
                ))}
            </dl>
            <p className="scoreboard__rules">
                Cố thêm earns myImpact − rivalImpact. Dừng lại earns +{WISE_EXIT_BONUS} on a red
                flag, −{LOST_CHANCE_PENALTY} otherwise.
            </p>
        </section>
    );
}

/** dt/dd pair. Returns a fragment: <dl> may only contain dt/dd groups. */
function ScoreRow({ label, value, metric }) {
    return (
        <>
            <dt>{label}</dt>
            <dd data-metric={metric}>{value}</dd>
        </>
    );
}
