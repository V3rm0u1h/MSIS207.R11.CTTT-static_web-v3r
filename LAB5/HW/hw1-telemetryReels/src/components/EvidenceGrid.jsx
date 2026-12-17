import { useMemo } from "react";
import EvidenceCard from "./EvidenceCard";
import Pagination from "./Pagination";
import { useAppDispatch, useAppState } from "../context/AppProvider";
import { selectFiltered, setPage } from "../context/appReducer";

// Slide 23 contract: filter + slice are derived in memory with useMemo.
// No secondary useEffect copies the page into local state; items are keyed
// by their stable _id, never by array index.
export default function EvidenceGrid() {
    const { evidenceList, filterTag, filterStage, currentPage, pageSize } = useAppState();
    const dispatch = useAppDispatch();

    const filtered = useMemo(
        () => selectFiltered(evidenceList, filterTag, filterStage),
        [evidenceList, filterTag, filterStage]
    );
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const page = Math.min(currentPage, totalPages);
    const paginated = useMemo(
        () => filtered.slice((page - 1) * pageSize, page * pageSize),
        [filtered, page, pageSize]
    );

    if (filtered.length === 0) {
        return <p className="evidence-grid__empty" role="status">No evidence clips match these filters.</p>;
    }

    return (
        <>
            <p className="evidence-grid__summary" role="status">
                Showing {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + paginated.length} of {filtered.length} clips
                {filtered.length !== evidenceList.length && ` (${evidenceList.length} in total)`}
            </p>
            <ul className="evidence-grid__list">
                {paginated.map((item) => (
                    <li key={item._id} className="evidence-grid__item">
                        <EvidenceCard data={item} />
                    </li>
                ))}
            </ul>
            <Pagination page={page} totalPages={totalPages} onPageChange={(p) => dispatch(setPage(p))} />
        </>
    );
}
