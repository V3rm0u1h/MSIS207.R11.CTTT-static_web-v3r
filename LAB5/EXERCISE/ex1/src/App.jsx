import { useState } from "react";
import { AppProvider, useAppState } from "./context/AppProvider";
import PeopleLayout from "./components/PeopleLayout";
import ThemeToggle from "./components/ThemeToggle";
import EvidenceGrid, { DEFAULT_PAGE_SIZE, getTotalPages, isValidClip } from "./components/EvidenceGrid";
import Pagination from "./components/Pagination";

// Archive entries go here. Expected shape per clip:
// { clip_id, title, description, source?, recorded_at?, media_url? }
// Intentionally empty: evidence must come from verified material, never placeholders.
const EVIDENCE_CLIPS = [];

function EvidenceArchive() {
    const { activeTab } = useAppState();
    // Local UI state, numeric from the start. Everything else is derived in render.
    const [page, setPage] = useState(1);
    const totalPages = getTotalPages(EVIDENCE_CLIPS.filter(isValidClip).length, DEFAULT_PAGE_SIZE);

    return (
        <section className="archive" aria-labelledby="archive-heading">
            <h2 id="archive-heading">
                Evidence archive <span className="archive__tab">· {activeTab}</span>
            </h2>
            <EvidenceGrid clips={EVIDENCE_CLIPS} page={page} pageSize={DEFAULT_PAGE_SIZE} />
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </section>
    );
}

export default function App() {
    return (
        <AppProvider>
            <PeopleLayout
                title="#JusticeForHimassTanVuu"
                subtitle="Evidence Dashboard"
                actions={<ThemeToggle />}
            >
                <EvidenceArchive />
            </PeopleLayout>
        </AppProvider>
    );
}
