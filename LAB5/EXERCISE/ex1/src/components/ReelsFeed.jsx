import ReelCard from "./ReelCard";
import { isValidClip } from "./EvidenceGrid";
import { useReels } from "../hooks/useReels";

// Vertical, snap-scrolling viewport. Focusable so Arrow/Page/Space keys scroll it.
export default function ReelsFeed() {
    const { status, reels, error, reload } = useReels();
    const valid = reels.filter(isValidClip);

    if (status === "loading") {
        return <p className="reels-empty" role="status">Loading reels…</p>;
    }

    if (status === "error") {
        return (
            <section className="reels-empty" aria-label="Reels unavailable">
                <p role="alert">Couldn’t load reels: {error}</p>
                <button type="button" className="reels-retry" onClick={reload}>Retry</button>
            </section>
        );
    }

    if (valid.length === 0) {
        return <p className="reels-empty">No reels available yet.</p>;
    }

    return (
        <section className="reels-container" aria-label="Reels" tabIndex={0}>
            {valid.map((clip, index) => (
                <ReelCard key={clip.clip_id} clip={clip} index={index} total={valid.length} />
            ))}
        </section>
    );
}
