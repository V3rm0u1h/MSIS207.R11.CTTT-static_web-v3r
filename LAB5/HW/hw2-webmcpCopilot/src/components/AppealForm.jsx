import { useEffect, useId, useState } from "react";
import { useAppState } from "../context/AppProvider";
import { PLAYER_TAGS } from "../context/appReducer";
import { fetchMyDrafts, postAppealDraft } from "../api/appealsApi";
import { REMEDY_LABELS, parseDraftInput } from "../mcp/draftCommunityAppeal";
import { REMEDIES, SUMMARY_MAX, SUMMARY_MIN } from "../mcp/schemas";

const EMPTY = { player: PLAYER_TAGS[0], reelIds: [], requestedRemedy: REMEDIES[0], summary: "" };

// Human side of draftCommunityAppeal: same schema, same sanitizer, same API.
// Submitting this form is the human's own action, so no extra consent step.
export default function AppealForm() {
    const { evidenceList } = useAppState();
    const ids = useId();
    const [values, setValues] = useState(EMPTY);
    const [status, setStatus] = useState({ kind: "idle", message: "" });
    const [drafts, setDrafts] = useState([]);
    const [version, setVersion] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        fetchMyDrafts({ signal: controller.signal })
            .then(setDrafts)
            .catch(() => {
                // The list is informational; a failure leaves it as it was.
            });
        return () => controller.abort();
    }, [version]);

    const reels = evidenceList.filter((r) => r.playerTag === values.player);
    const update = (patch) => setValues((v) => ({ ...v, ...patch }));

    const submit = async (event) => {
        event.preventDefault();
        const parsed = parseDraftInput(values);
        if (!parsed.ok) {
            setStatus({ kind: "error", message: parsed.message });
            return;
        }
        setStatus({ kind: "pending", message: "Saving draft…" });
        try {
            await postAppealDraft({ ...parsed.data, origin: "human" });
            setValues(EMPTY);
            setStatus({ kind: "ok", message: "Draft saved." });
            setVersion((n) => n + 1);
        } catch (err) {
            setStatus({ kind: "error", message: err.message });
        }
    };

    return (
        <section className="appeal-form" aria-labelledby={`${ids}-h`}>
            <h3 id={`${ids}-h`}>Draft a community appeal</h3>
            <form onSubmit={submit} noValidate>
                <fieldset className="filter-bar__group">
                    <legend>Player</legend>
                    {PLAYER_TAGS.map((tag) => (
                        <label key={tag} className="appeal-form__choice">
                            <input type="radio" name="player" value={tag} checked={values.player === tag}
                                onChange={() => update({ player: tag, reelIds: [] })} />
                            {tag}
                        </label>
                    ))}
                </fieldset>
                <fieldset className="filter-bar__group">
                    <legend>Evidence reels (1–5)</legend>
                    {reels.map((r) => (
                        <label key={r._id} className="appeal-form__choice">
                            <input type="checkbox" checked={values.reelIds.includes(r._id)}
                                onChange={(e) => update({ reelIds: e.target.checked ? [...values.reelIds, r._id] : values.reelIds.filter((x) => x !== r._id) })} />
                            {r._id}
                        </label>
                    ))}
                </fieldset>
                <label className="appeal-form__field">
                    Requested remedy
                    <select value={values.requestedRemedy} onChange={(e) => update({ requestedRemedy: e.target.value })}>
                        {REMEDIES.map((r) => <option key={r} value={r}>{REMEDY_LABELS[r]}</option>)}
                    </select>
                </label>
                <label className="appeal-form__field">
                    Summary ({SUMMARY_MIN}–{SUMMARY_MAX} characters, plain text)
                    <textarea rows={5} maxLength={SUMMARY_MAX} value={values.summary}
                        aria-describedby={`${ids}-status`} onChange={(e) => update({ summary: e.target.value })} />
                </label>
                <button type="submit" className="filter-bar__button" disabled={status.kind === "pending"}>Save draft</button>
                <p id={`${ids}-status`} role={status.kind === "error" ? "alert" : "status"} className="appeal-form__status">
                    {status.message}
                </p>
            </form>
            <h4>My drafts</h4>
            {drafts.length === 0 ? <p>No drafts yet.</p> : (
                <ol className="appeal-form__drafts">
                    {drafts.map((d) => (
                        <li key={d._id}>
                            <strong>{d.player}</strong> · {REMEDY_LABELS[d.requestedRemedy]} · by {d.origin === "agent" ? "AI agent (approved by you)" : "you"}
                            <blockquote>{d.summary}</blockquote>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}
