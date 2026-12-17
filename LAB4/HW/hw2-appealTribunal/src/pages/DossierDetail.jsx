import { Link, useParams } from "react-router";
import AppealSection from "../components/AppealSection.jsx";
import { assertDossier, findDossier, STATUS_LABELS } from "../data/dossiers.js";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const formatDate = (iso) => `${dateFormat.format(new Date(iso))} UTC`;

/**
 * Sprint 1 contract (slide 23, PersonDetail) for /dossier/:playerID:
 * - the id comes only from useParams() (already decoded by the router);
 * - an exact people.find()-style lookup (findDossier);
 * - an explicit 404 boundary before any property of the record is read;
 * - semantic <dl>/<dt>/<dd> rendering.
 * The requested id is never echoed back into the page (no URL-controlled text).
 */
export default function DossierDetail({ dossiers, clockOffsetMs = 0 }) {
    // Parameter extraction with useParams
    const { playerID } = useParams();
    // Record retrieval
    const found = findDossier(dossiers, playerID);

    // Explicit 404 boundary guard
    if (!found) {
        return (
            <section className="not-found" aria-labelledby="dossier-404">
                <h2 id="dossier-404">404</h2>
                <p role="alert">404: Player Dossier Not Found</p>
                <Link to="/dossier">Back to all cases</Link>
            </section>
        );
    }

    // Rule 2: the full record is checked before any of it reaches the DOM. A
    // corrupt record throws here and lands in this route's errorElement.
    const player = assertDossier(found);
    const headingId = `dossier-${player.playerID}-heading`;
    return (
        <article className="dossier" aria-labelledby={headingId} data-player-id={player.playerID}>
            <h2 id={headingId}>{player.handle}</h2>
            <dl className="player-details">
                <dt>Name</dt>
                <dd>{player.handle}</dd>
                <dt>Role</dt>
                <dd>{player.role}</dd>
                <dt>Team</dt>
                <dd>{player.team}</dd>
                <dt>Case number</dt>
                <dd>{player.caseNumber}</dd>
                <dt>Match</dt>
                <dd>{player.matchId}</dd>
                <dt>Allegation</dt>
                <dd>{player.allegation}</dd>
                <dt>Provisional sanction</dt>
                <dd>{player.sanction}</dd>
                <dt>Status</dt>
                <dd data-status={player.status}>{STATUS_LABELS[player.status]}</dd>
                <dt>Filed</dt>
                <dd>
                    <time dateTime={player.filedAt}>{formatDate(player.filedAt)}</time>
                </dd>
                <dt>Appeal SLA deadline</dt>
                <dd>
                    <time dateTime={player.slaDeadline}>{formatDate(player.slaDeadline)}</time>
                </dd>
            </dl>
            {/* key: a different player gets a fresh form, timer and inspector. */}
            <AppealSection key={player.playerID} player={player} clockOffsetMs={clockOffsetMs} />
        </article>
    );
}
