// Pure reducer for the Evidence Dashboard.
// No DOM access, no side effects, never mutates `state`.

export const THEMES = Object.freeze(["dark", "light"]);
export const TABS = Object.freeze(["reels", "photos", "documents"]);

export const ActionTypes = Object.freeze({
    TOGGLE_THEME: "TOGGLE_THEME",
    SET_THEME: "SET_THEME",
    SET_ACTIVE_TAB: "SET_ACTIVE_TAB"
});

export const initialState = Object.freeze({
    theme: "dark",
    activeTab: "reels"
});

const isTheme = (value) => typeof value === "string" && THEMES.includes(value);
const isTab = (value) => typeof value === "string" && TABS.includes(value);

export function appReducer(state, action) {
    // Typeguard: a malformed action must never corrupt state.
    if (action === null || typeof action !== "object" || typeof action.type !== "string") {
        return state;
    }

    switch (action.type) {
        case ActionTypes.TOGGLE_THEME:
            return { ...state, theme: state.theme === "dark" ? "light" : "dark" };

        case ActionTypes.SET_THEME:
            if (!isTheme(action.payload) || action.payload === state.theme) {
                return state;
            }
            return { ...state, theme: action.payload };

        case ActionTypes.SET_ACTIVE_TAB:
            if (!isTab(action.payload) || action.payload === state.activeTab) {
                return state;
            }
            return { ...state, activeTab: action.payload };

        default:
            return state;
    }
}
