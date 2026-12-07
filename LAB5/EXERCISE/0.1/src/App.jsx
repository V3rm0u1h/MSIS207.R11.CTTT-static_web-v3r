import { useState } from "react";
import { AppProvider, useAppState } from "./context/AppProvider";
import ThemeToggle from "./components/ThemeToggle";
import EvidenceGrid, { DEFAULT_PAGE_SIZE, getTotalPages, isValidClip } from "./components/EvidenceGrid";
import Pagination from "./components/Pagination";

// Archive entries go here. Expected shape per clip:
// { clip_id, title, description, source?, recorded_at?, media_url? }
// Intentionally empty: evidence must come from verified material, never placeholders.
const EVIDENCE_CLIPS = [];

function Dashboard() {
    const { theme, activeTab } = useAppState();
    const [page, setPage] = useState(1);

    const totalPages = getTotalPages(EVIDENCE_CLIPS.filter(isValidClip).length, DEFAULT_PAGE_SIZE);

    // Theme is derived from centralized state and rendered declaratively.
    return (
        <main className="app-shell" data-theme={theme}>
            <header className="app-header">
                <h1>#JusticeForHimassTanVuu</h1>
                <p>Evidence Dashboard · {activeTab}</p>
                <ThemeToggle />
            </header>
            <EvidenceGrid clips={EVIDENCE_CLIPS} page={page} pageSize={DEFAULT_PAGE_SIZE} />
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </main>
    );
}

export default function App() {
    return (
        <AppProvider>
            <Dashboard />
        </AppProvider>
    );
}
