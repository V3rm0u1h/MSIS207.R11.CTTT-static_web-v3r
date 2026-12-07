import { memo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// Stateless controls: the parent owns `page`; every request is clamped to [1, totalPages].
function Pagination({ page, totalPages, onPageChange }) {
    if (!Number.isInteger(totalPages) || totalPages < 1 || typeof onPageChange !== "function") {
        return null;
    }

    const current = clamp(Number.isInteger(page) ? page : 1, 1, totalPages);
    const goTo = (target) => {
        const next = clamp(target, 1, totalPages);
        if (next !== current) onPageChange(next);
    };

    const handleKeyDown = (event) => {
        const keyMap = {
            ArrowLeft: current - 1,
            ArrowRight: current + 1,
            Home: 1,
            End: totalPages
        };
        if (event.key in keyMap) {
            event.preventDefault();
            goTo(keyMap[event.key]);
        }
    };

    const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

    return (
        <nav className="pagination" aria-label="Evidence pages" onKeyDown={handleKeyDown}>
            <button
                type="button"
                className="pagination__step"
                onClick={() => goTo(current - 1)}
                disabled={current <= 1}
                aria-label="Previous page"
            >
                <ChevronLeft size={16} aria-hidden="true" /> Prev
            </button>
            <ol className="pagination__pages">
                {pages.map((n) => (
                    <li key={n}>
                        <button
                            type="button"
                            className="pagination__page"
                            onClick={() => goTo(n)}
                            aria-label={`Page ${n} of ${totalPages}`}
                            aria-current={n === current ? "page" : undefined}
                        >
                            {n}
                        </button>
                    </li>
                ))}
            </ol>
            <button
                type="button"
                className="pagination__step"
                onClick={() => goTo(current + 1)}
                disabled={current >= totalPages}
                aria-label="Next page"
            >
                Next <ChevronRight size={16} aria-hidden="true" />
            </button>
        </nav>
    );
}

export default memo(Pagination);
