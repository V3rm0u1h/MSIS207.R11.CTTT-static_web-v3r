import { useCallback, useMemo } from "react";
import ReelCard from "./ReelCard";
import { useAppDispatch, useAppState } from "../context/AppProvider";
import { ActionTypes, selectFiltered } from "../context/appReducer";

// Vertical, snap-scrolling viewport over the same derived, filtered list the
// archive shows. Focusable so Arrow/Page/Space keys scroll it.
export default function ReelsFeed({ onRetry }) {
    const { evidenceStatus, evidenceError, evidenceList, filterTag, filterStage } = useAppState();
    const dispatch = useAppDispatch();
    // A confirmed signature updates the shared list, so the archive and a
    // re-mounted reel show the server's count, not a stale one.
    const onConfirmed = useCallback((reel) => dispatch({ type: ActionTypes.EVIDENCE_MERGED, payload: [reel] }), [dispatch]);
    const reels = useMemo(
        () => selectFiltered(evidenceList, filterTag, filterStage),
        [evidenceList, filterTag, filterStage]
    );

    if (evidenceStatus === "loading") {
        return <p className="reels-empty" role="status">Loading reels…</p>;
    }
    if (evidenceStatus === "error") {
        return (
            <section className="reels-empty" aria-label="Reels unavailable">
                <p role="alert">Couldn’t load reels: {evidenceError}</p>
                <button type="button" className="reels-retry" onClick={onRetry}>Retry</button>
            </section>
        );
    }
    if (reels.length === 0) {
        return <p className="reels-empty" role="status">No reels match the current filters.</p>;
    }

    return (
        <section className="reels-container" aria-label="Reels" tabIndex={0}>
            {reels.map((clip, index) => (
                <ReelCard key={clip._id} clip={clip} index={index} total={reels.length} onConfirmed={onConfirmed} />
            ))}
        </section>
    );
}
