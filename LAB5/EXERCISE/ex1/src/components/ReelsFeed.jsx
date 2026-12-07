import ReelCard from "./ReelCard";
import { isValidClip } from "./EvidenceGrid";

// Vertical, snap-scrolling viewport. Focusable so Arrow/Page/Space keys scroll it.
export default function ReelsFeed({ clips }) {
    const reels = Array.isArray(clips) ? clips.filter(isValidClip) : [];

    if (reels.length === 0) {
        return <p className="reels-empty">No reels available yet.</p>;
    }

    return (
        <section className="reels-container" aria-label="Reels" tabIndex={0}>
            {reels.map((clip, index) => (
                <ReelCard key={clip.clip_id} clip={clip} index={index} total={reels.length} />
            ))}
        </section>
    );
}
