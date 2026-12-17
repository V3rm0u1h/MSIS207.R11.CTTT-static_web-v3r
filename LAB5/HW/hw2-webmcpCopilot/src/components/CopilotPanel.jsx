import { useEffect, useMemo, useState } from "react";
import { useAppState } from "../context/AppProvider";
import { PLAYER_TAGS } from "../context/appReducer";
import { fetchCaseFile } from "../api/caseApi";
import { analyzeTelemetry, compareTimeline } from "../mcp/analysis";

const PHASE_LABELS = {
    "before-first-notice": "Before the first notice",
    "between-notices": "Between the notices",
    "after-exclusion": "After the 19 Sep exclusion",
    "after-ruling": "After the ruling"
};

// Human side of the dual interface: the same analysis the read-only WebMCP
// tools return to agents, rendered as tables.
export default function CopilotPanel({ children }) {
    const { evidenceList, evidenceStatus } = useAppState();
    const [player, setPlayer] = useState(PLAYER_TAGS[0]);
    const [caseState, setCaseState] = useState({ status: "loading", data: null });

    useEffect(() => {
        const controller = new AbortController();
        fetchCaseFile({ signal: controller.signal })
            .then((data) => setCaseState({ status: "ready", data }))
            .catch((err) => {
                if (err.name !== "AbortError") setCaseState({ status: "error", data: null });
            });
        return () => controller.abort();
    }, []);

    const reels = useMemo(() => evidenceList.filter((r) => r.playerTag === player), [evidenceList, player]);
    const telemetry = useMemo(() => analyzeTelemetry(reels), [reels]);
    const comparison = useMemo(
        () => (caseState.data ? compareTimeline(caseState.data, reels, player) : null),
        [caseState.data, reels, player]
    );

    return (
        <section className="copilot" aria-labelledby="copilot-heading">
            <h2 id="copilot-heading">Evidence copilot</h2>
            <p className="copilot__intro">
                Humans use this page; browser AI agents call the same analysis through WebMCP tools
                (<code>queryEvidenceTelemetry</code>, <code>compareBanTimeline</code>, <code>draftCommunityAppeal</code>).
            </p>
            <fieldset className="filter-bar__group">
                <legend>Player</legend>
                <ul className="filter-bar__options">
                    {PLAYER_TAGS.map((tag) => (
                        <li key={tag}>
                            <button type="button" className="filter-bar__button" aria-pressed={player === tag} onClick={() => setPlayer(tag)}>
                                {tag}
                            </button>
                        </li>
                    ))}
                </ul>
            </fieldset>

            {evidenceStatus !== "ready" ? (
                <p role="status">Loading evidence…</p>
            ) : (
                <table className="copilot__table">
                    <caption>Telemetry for {player} (sample values)</caption>
                    <thead>
                        <tr>
                            <th scope="col">Reel</th>
                            <th scope="col">Frame rate</th>
                            <th scope="col">Vertical recoil</th>
                            <th scope="col">Sync offset</th>
                        </tr>
                    </thead>
                    <tbody>
                        {telemetry.clips.map((c) => (
                            <tr key={c.reelId}>
                                <th scope="row">{c.reelId}</th>
                                <td>{c.fps} fps {c.fpsStable ? "(stable)" : "(below 60)"}</td>
                                <td>{c.verticalRecoilDeg}°</td>
                                <td>{c.syncOffsetMs} ms = {c.syncOffsetFrames} frames {c.desync ? "(desync)" : ""}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            {caseState.status === "error" && <p role="alert">Couldn’t load the ban log.</p>}
            {comparison && (
                <section aria-labelledby="compare-heading">
                    <h3 id="compare-heading">Ban log vs handcam clips</h3>
                    <ol className="copilot__phases">
                        {comparison.clips.map((c) => (
                            <li key={c.reelId} data-conflict={c.provenanceConflict || undefined}>
                                <strong>{c.reelId}</strong>: <time dateTime={c.recordedAt}>{c.recordedAt.slice(0, 10)}</time>,{" "}
                                {PHASE_LABELS[c.phase]} ({c.daysBeforeRuling} days before the {comparison.ruling.date} ruling)
                            </li>
                        ))}
                    </ol>
                    <h4>Findings</h4>
                    <ul>
                        {comparison.findings.length === 0 ? <li>No conflicts found.</li> : comparison.findings.map((f) => <li key={f}>{f}</li>)}
                    </ul>
                </section>
            )}
            {children}
        </section>
    );
}
