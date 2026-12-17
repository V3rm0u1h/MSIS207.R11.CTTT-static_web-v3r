import { Link } from "react-router";
import { assertNavEntries, STATUS_LABELS } from "../data/dossiers.js";

/** /dossier index: every case with its status, linking to the dossier. */
export default function DossierIndex({ dossiers }) {
    const records = assertNavEntries(dossiers);
    return (
        <article aria-labelledby="case-index-heading">
            <h2 id="case-index-heading">Open fair-play cases</h2>
            <ul className="case-list">
                {records.map((p) => (
                    <li key={p.playerID}>
                        <Link to={`/dossier/${p.playerID}`}>{p.handle}</Link>
                        {" — "}
                        {String(p.caseNumber ?? "")} · {STATUS_LABELS[p.status] ?? "Unknown status"}
                    </li>
                ))}
            </ul>
        </article>
    );
}
