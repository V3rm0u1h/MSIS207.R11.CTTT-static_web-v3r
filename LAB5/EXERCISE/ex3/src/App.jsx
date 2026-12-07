import { lazy, Suspense, useState } from "react";
import { AppProvider, useAppState } from "./context/AppProvider";
import PeopleLayout from "./components/PeopleLayout";
import ThemeToggle from "./components/ThemeToggle";
import ViewTabs from "./components/ViewTabs";
import ReelsFeed from "./components/ReelsFeed";
import ChatRoom from "./components/ChatRoom";
import AuthButton from "./components/AuthButton";
import { AuthProvider } from "./context/AuthProvider";
import { useEvidenceMcp } from "./hooks/useEvidenceMcp";
import { useSupportMessageMcp } from "./hooks/useSupportMessageMcp";
import EvidenceGrid, { DEFAULT_PAGE_SIZE, getTotalPages, isValidClip } from "./components/EvidenceGrid";
import Pagination from "./components/Pagination";
import { EVIDENCE_CLIPS } from "./data/clips";

// Dev-only simulated agent panel (code-split; dropped from production builds).
const AgentConsole =
    import.meta.env.DEV && import.meta.env.VITE_WEBMCP_DEV_SHIM === "true"
        ? lazy(() => import("./components/AgentConsole"))
        : null;

function EvidenceArchive() {
    // Local UI state, numeric from the start. Everything else is derived in render.
    const [page, setPage] = useState(1);
    const totalPages = getTotalPages(EVIDENCE_CLIPS.filter(isValidClip).length, DEFAULT_PAGE_SIZE);

    return (
        <section className="archive" aria-labelledby="archive-heading">
            <h2 id="archive-heading">Evidence archive</h2>
            <EvidenceGrid clips={EVIDENCE_CLIPS} page={page} pageSize={DEFAULT_PAGE_SIZE} />
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </section>
    );
}

function Dashboard() {
    const { activeTab } = useAppState();
    const isReels = activeTab === "reels";

    // WebMCP tools for browser agents (registered once for the whole dashboard).
    useEvidenceMcp();
    useSupportMessageMcp();

    return (
        <PeopleLayout
            title="#JusticeForHimassTanVuu"
            subtitle="Evidence Dashboard"
            immersive={isReels}
            actions={
                <>
                    <ViewTabs />
                    <AuthButton />
                    <ThemeToggle />
                </>
            }
        >
            {isReels && <ReelsFeed />}
            {activeTab === "archive" && <EvidenceArchive />}
            {activeTab === "room" && (
                <>
                    <ChatRoom />
                    {AgentConsole && (
                        <Suspense fallback={null}>
                            <AgentConsole />
                        </Suspense>
                    )}
                </>
            )}
        </PeopleLayout>
    );
}

export default function App() {
    return (
        <AppProvider>
            <AuthProvider>
                <Dashboard />
            </AuthProvider>
        </AppProvider>
    );
}
