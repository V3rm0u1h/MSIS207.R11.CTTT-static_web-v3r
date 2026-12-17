import { AppProvider, useAppState } from "./context/AppProvider";
import PeopleLayout from "./components/PeopleLayout";
import ThemeToggle from "./components/ThemeToggle";
import ViewTabs from "./components/ViewTabs";
import ReelsFeed from "./components/ReelsFeed";
import EvidenceGrid from "./components/EvidenceGrid";
import FilterBar from "./components/FilterBar";
import CaseTimeline from "./components/CaseTimeline";
import CopilotPanel from "./components/CopilotPanel";
import AppealForm from "./components/AppealForm";
import ChatStream from "./components/ChatStream";
import ConsentHost from "./components/ConsentHost";
import { createDraftCommunityAppealTool } from "./mcp/draftCommunityAppeal";
import { useEvidenceLoader, useFilterActions } from "./hooks/useEvidence";
import { useWebMcpTools } from "./hooks/useWebMcpTools";
import { createCompareBanTimelineTool, createQueryEvidenceTelemetryTool } from "./mcp/readOnlyTools";

// Module-level, so the registration effect runs once per mount.
const createAgentTools = () => [
    createQueryEvidenceTelemetryTool(),
    createCompareBanTimelineTool(),
    createDraftCommunityAppealTool()
];

function EvidenceArchive({ onRetry }) {
    const { evidenceStatus, evidenceError, filterTag, filterStage } = useAppState();
    const changeFilter = useFilterActions();

    return (
        <section className="archive" aria-labelledby="archive-heading">
            <h2 id="archive-heading">Evidence archive</h2>
            <FilterBar filterTag={filterTag} filterStage={filterStage} onChange={changeFilter} />
            {evidenceStatus === "loading" && <p role="status">Loading evidence…</p>}
            {evidenceStatus === "error" && (
                <p role="alert">
                    Couldn’t load evidence: {evidenceError}{" "}
                    <button type="button" className="reels-retry" onClick={onRetry}>Retry</button>
                </p>
            )}
            {evidenceStatus === "ready" && <EvidenceGrid />}
        </section>
    );
}

function Dashboard() {
    const { activeTab } = useAppState();
    const reload = useEvidenceLoader();
    useWebMcpTools(createAgentTools);

    return (
        <PeopleLayout
            title="#JusticeForHimassTanVuu"
            subtitle="Telemetry Reels Platform"
            actions={
                <>
                    <ViewTabs />
                    <ThemeToggle />
                </>
            }
        >
            {activeTab === "reels" && <ReelsFeed onRetry={reload} />}
            {activeTab === "archive" && <EvidenceArchive onRetry={reload} />}
            {activeTab === "case" && <CaseTimeline />}
            {activeTab === "copilot" && (
                <CopilotPanel>
                    <AppealForm />
                    <ChatStream />
                </CopilotPanel>
            )}
            <ConsentHost />
        </PeopleLayout>
    );
}

export default function App() {
    return (
        <AppProvider>
            <Dashboard />
        </AppProvider>
    );
}
