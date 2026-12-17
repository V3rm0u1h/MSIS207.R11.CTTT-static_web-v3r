import { memo } from "react";
import { useAppDispatch, useAppState } from "../context/AppProvider";
import { TABS, setActiveTab } from "../context/appReducer";

const LABELS = { reels: "Reels", archive: "Evidence", case: "Case file", copilot: "Copilot" };

// View switcher backed by the reducer's activeTab (no local copy of that state).
function ViewTabs() {
    const { activeTab } = useAppState();
    const dispatch = useAppDispatch();

    return (
        <nav className="view-tabs" aria-label="Dashboard views">
            <ul>
                {TABS.map((tab) => (
                    <li key={tab}>
                        <button
                            type="button"
                            className="view-tabs__button"
                            aria-current={tab === activeTab ? "page" : undefined}
                            onClick={() => dispatch(setActiveTab(tab))}
                        >
                            {LABELS[tab] ?? tab}
                        </button>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

export default memo(ViewTabs);
