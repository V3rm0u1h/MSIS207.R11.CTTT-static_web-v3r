import { assertDossier } from "../data/dossiers.js";
import { useForumMessages } from "../hooks/useForumMessages.js";
import AppealSection from "./AppealSection.jsx";
import ForumPanel from "./ForumPanel.jsx";

/** Appeal text posted to the case forum: the statement, plus the evidence link if any. */
export function appealMessage(snapshot) {
    const evidence = snapshot.evidenceUrl ? `\nEvidence: ${snapshot.evidenceUrl}` : "";
    return { author: snapshot.appellant, text: `[APPEAL ${snapshot.matchId}] ${snapshot.statement}${evidence}` };
}

/**
 * Everything interactive for ONE dossier: the SLA-gated appeal form and the
 * case forum. A filed appeal is POSTed into the forum (full-stack), and the
 * hook's refetch shows it in the discussion. Rendered with key={playerID}.
 */
export default function CaseWorkspace({ player }) {
    const dossier = assertDossier(player);
    const forum = useForumMessages(dossier.playerID);
    return (
        <>
            <AppealSection player={dossier} onAppeal={(_, snapshot) => forum.postMessage(appealMessage(snapshot))} />
            <ForumPanel forum={forum} />
        </>
    );
}
