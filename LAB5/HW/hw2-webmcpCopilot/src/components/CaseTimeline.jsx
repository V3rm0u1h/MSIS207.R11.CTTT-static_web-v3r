import { useEffect, useState } from "react";
import { fetchCaseFile } from "../api/caseApi";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Esports case verification: the sourced ban timeline from the API. Every
// entry links its sources; disagreements between sources are listed, not hidden.
export default function CaseTimeline() {
    const [state, setState] = useState({ status: "loading", data: null, error: null });

    useEffect(() => {
        const controller = new AbortController();
        fetchCaseFile({ signal: controller.signal })
            .then((data) => setState({ status: "ready", data, error: null }))
            .catch((error) => {
                if (error.name !== "AbortError") setState({ status: "error", data: null, error: error.message });
            });
        return () => controller.abort();
    }, []);

    if (state.status === "loading") return <p role="status">Loading case file…</p>;
    if (state.status === "error") return <p role="alert">Couldn’t load the case file: {state.error}</p>;

    const { event, publisher, banDate, players, timeline, discrepancies, telemetryNotice } = state.data;
    return (
        <article className="case-file" aria-labelledby="case-heading">
            <header>
                <h2 id="case-heading">Case file: {event}</h2>
                <p>
                    {publisher} ruling of <time dateTime={banDate}>{DATE.format(new Date(banDate))}</time>.{" "}
                    Players: {players.map((p) => `${p.tag} (${p.team})`).join(", ")}.
                </p>
            </header>
            <ol className="case-timeline">
                {timeline.map((entry) => (
                    <li key={entry.id} className="case-timeline__entry" data-ban={entry.date === banDate || undefined}>
                        <h3>
                            <time dateTime={entry.date}>{entry.dateLabel ?? DATE.format(new Date(entry.date))}</time>
                            {" · "}{entry.title}
                        </h3>
                        <p>{entry.summary}</p>
                        <ul className="case-timeline__sources" aria-label={`Sources for ${entry.title}`}>
                            {entry.sources.map((source) => (
                                <li key={source.url}>
                                    <a href={source.url} target="_blank" rel="noopener noreferrer">
                                        {source.label}<span className="visually-hidden"> (opens in a new tab)</span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ol>
            <section aria-labelledby="discrepancies-heading">
                <h3 id="discrepancies-heading">Where the sources disagree</h3>
                <ul>
                    {discrepancies.map((text) => <li key={text}>{text}</li>)}
                </ul>
                <p className="case-file__notice">{telemetryNotice}</p>
            </section>
        </article>
    );
}
