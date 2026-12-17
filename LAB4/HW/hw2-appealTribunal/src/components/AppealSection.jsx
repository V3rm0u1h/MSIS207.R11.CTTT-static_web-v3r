import { useState } from "react";
import { assertDossier } from "../data/dossiers.js";
import ShowData from "../form/ShowData.jsx";
import { useServerClock } from "../hooks/ServerClock.jsx";
import { useAppealSlaTimer } from "../hooks/useAppealSlaTimer.js";
import AppealForm from "./AppealForm.jsx";
import SlaCountdown from "./SlaCountdown.jsx";

/**
 * SLA countdown + appeal form + inspector for ONE dossier. DossierDetail
 * renders it with key={playerID}, so switching dossiers starts a clean form.
 *
 * The form is only offered while the SLA window is open: `closed` is derived
 * from the timer and the case status on every render, never stored.
 */
export default function AppealSection({ player, onAppeal }) {
    const dossier = assertDossier(player);
    if (onAppeal !== undefined && typeof onAppeal !== "function") {
        throw new TypeError("onAppeal must be a function when given");
    }
    // System-clock delta measured against GET /api/time (0 until synced).
    const clock = useServerClock();
    const { remainingMs, expired } = useAppealSlaTimer(dossier.slaDeadline, clock.offsetMs);
    const [submitted, setSubmitted] = useState(null);
    const closed = expired || dossier.status === "SLA_CLOSED";

    // If onAppeal rejects, SimpleForm shows the error and the snapshot is not
    // recorded as submitted.
    async function handleSubmit(snapshot) {
        await onAppeal?.(dossier, snapshot);
        setSubmitted(snapshot);
    }

    return (
        <section className="appeal" aria-label="Appeal">
            <SlaCountdown remainingMs={remainingMs} expired={expired} deadlineIso={dossier.slaDeadline} clock={clock} />
            {closed ? (
                <p className="panel appeal__closed">No new appeals: the window for case {dossier.caseNumber} is closed.</p>
            ) : (
                <section className="panel">
                    <AppealForm player={dossier} onSubmit={handleSubmit} />
                </section>
            )}
            {submitted && <ShowData data={submitted} title="Submitted appeal" />}
        </section>
    );
}
