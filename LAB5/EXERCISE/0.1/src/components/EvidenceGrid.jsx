import EvidenceCard from "./EvidenceCard";

export const DEFAULT_PAGE_SIZE = 6;

// Typeguards: only well-formed clips with a stable identifier are rendered.
const isValidId = (id) =>
    (typeof id === "string" && id.trim() !== "") || (typeof id === "number" && Number.isFinite(id));

export const isValidClip = (clip) =>
    clip !== null && typeof clip === "object" && isValidId(clip.clip_id);

const toPositiveInt = (value, fallback) =>
    Number.isInteger(value) && value > 0 ? value : fallback;

// Pure helper shared with the page controls so both sides use one formula.
export function getTotalPages(itemCount, pageSize = DEFAULT_PAGE_SIZE) {
    const size = toPositiveInt(pageSize, DEFAULT_PAGE_SIZE);
    const count = Number.isInteger(itemCount) && itemCount > 0 ? itemCount : 0;
    return Math.ceil(count / size);
}

export default function EvidenceGrid({ clips, page, pageSize = DEFAULT_PAGE_SIZE }) {
    const validClips = Array.isArray(clips) ? clips.filter(isValidClip) : [];
    const size = toPositiveInt(pageSize, DEFAULT_PAGE_SIZE);

    // Derived synchronously during render: no state copies, no useEffect.
    const totalPages = getTotalPages(validClips.length, size);
    const currentPage = Math.min(toPositiveInt(page, 1), Math.max(totalPages, 1));
    const startIndex = (currentPage - 1) * size;
    const visibleItems = validClips.slice(startIndex, startIndex + size);

    if (visibleItems.length === 0) {
        return (
            <section className="evidence-grid" aria-label="Evidence archive">
                <p className="evidence-grid__empty">No evidence clips have been archived yet.</p>
            </section>
        );
    }

    return (
        <section className="evidence-grid" aria-label="Evidence archive">
            <p className="evidence-grid__summary" aria-live="polite">
                Showing {startIndex + 1}–{startIndex + visibleItems.length} of {validClips.length} clips
                (page {currentPage} of {totalPages})
            </p>
            <ul className="evidence-grid__list">
                {visibleItems.map((clip) => (
                    <li key={clip.clip_id} className="evidence-grid__item">
                        <EvidenceCard clip={clip} />
                    </li>
                ))}
            </ul>
        </section>
    );
}
