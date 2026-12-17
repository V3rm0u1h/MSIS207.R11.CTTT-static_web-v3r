// Pure reducer for the Telemetry Reels platform.
// No DOM access, no side effects, never mutates `state`.

export const THEMES = Object.freeze(["dark", "light"]);
export const TABS = Object.freeze(["reels", "archive", "case", "copilot"]);
export const PLAYER_TAGS = Object.freeze(["Himass", "TanVuu"]);
export const STAGES = Object.freeze([
    Object.freeze({ id: "asia-stars-day-1", label: "Day 1" }),
    Object.freeze({ id: "asia-stars-day-2", label: "Day 2" }),
    Object.freeze({ id: "asia-stars-day-3", label: "Day 3" })
]);
const STAGE_IDS = STAGES.map((s) => s.id);

export const ActionTypes = Object.freeze({
    TOGGLE_THEME: "TOGGLE_THEME",
    SET_ACTIVE_TAB: "SET_ACTIVE_TAB",
    EVIDENCE_LOADING: "EVIDENCE_LOADING",
    EVIDENCE_LOADED: "EVIDENCE_LOADED",
    EVIDENCE_FAILED: "EVIDENCE_FAILED",
    EVIDENCE_MERGED: "EVIDENCE_MERGED",
    SET_FILTER: "SET_FILTER",
    SET_PAGE: "SET_PAGE"
});

export const initialState = Object.freeze({
    theme: "dark",
    activeTab: "reels",
    evidenceStatus: "loading",
    evidenceError: null,
    evidenceList: Object.freeze([]),
    filterTag: null,     // null = all players
    filterStage: null,   // null = all stages
    currentPage: 1,
    pageSize: 4
});

export const toggleTheme = () => ({ type: ActionTypes.TOGGLE_THEME });
export const setActiveTab = (tab) => ({ type: ActionTypes.SET_ACTIVE_TAB, payload: tab });
export const setFilter = (filter) => ({ type: ActionTypes.SET_FILTER, payload: filter });
export const setPage = (page) => ({ type: ActionTypes.SET_PAGE, payload: page });

const isTab = (value) => typeof value === "string" && TABS.includes(value);
const isFilterValue = (value, allowed) => value === null || (typeof value === "string" && allowed.includes(value));
const isReelList = (value) => Array.isArray(value) && value.every((r) => r && typeof r._id === "string");

export function appReducer(state, action) {
    // Typeguard: a malformed action must never corrupt state.
    if (action === null || typeof action !== "object" || typeof action.type !== "string") {
        return state;
    }
    const { payload } = action;

    switch (action.type) {
        case ActionTypes.TOGGLE_THEME:
            return { ...state, theme: state.theme === "dark" ? "light" : "dark" };

        case ActionTypes.SET_ACTIVE_TAB:
            return isTab(payload) && payload !== state.activeTab ? { ...state, activeTab: payload } : state;

        case ActionTypes.EVIDENCE_LOADING:
            return { ...state, evidenceStatus: "loading", evidenceError: null };

        case ActionTypes.EVIDENCE_LOADED:
            return isReelList(payload)
                ? { ...state, evidenceStatus: "ready", evidenceError: null, evidenceList: payload }
                : state;

        case ActionTypes.EVIDENCE_FAILED:
            return { ...state, evidenceStatus: "error", evidenceError: typeof payload === "string" ? payload : "Request failed" };

        // Fresher copies of some reels (a filtered refresh or one endorsement):
        // replace them by _id, keep everything else and the original order.
        case ActionTypes.EVIDENCE_MERGED: {
            if (!isReelList(payload) || payload.length === 0) return state;
            const fresh = new Map(payload.map((r) => [r._id, r]));
            return { ...state, evidenceList: state.evidenceList.map((r) => fresh.get(r._id) ?? r) };
        }

        // Changing a filter resets to page 1 here, in the same update, so no
        // effect is needed to "fix" an out-of-range page afterwards.
        case ActionTypes.SET_FILTER: {
            if (payload === null || typeof payload !== "object") return state;
            const filterTag = "filterTag" in payload ? payload.filterTag : state.filterTag;
            const filterStage = "filterStage" in payload ? payload.filterStage : state.filterStage;
            if (!isFilterValue(filterTag, PLAYER_TAGS) || !isFilterValue(filterStage, STAGE_IDS)) return state;
            if (filterTag === state.filterTag && filterStage === state.filterStage) return state;
            return { ...state, filterTag, filterStage, currentPage: 1 };
        }

        case ActionTypes.SET_PAGE:
            return Number.isInteger(payload) && payload >= 1 && payload !== state.currentPage
                ? { ...state, currentPage: payload }
                : state;

        default:
            return state;
    }
}

/** Pure selector shared by the grid and the reels feed. */
export function selectFiltered(evidenceList, filterTag, filterStage) {
    return evidenceList.filter(
        (e) => (!filterTag || e.playerTag === filterTag) && (!filterStage || e.stage === filterStage)
    );
}
