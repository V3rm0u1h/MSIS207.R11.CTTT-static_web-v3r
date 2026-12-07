import { memo, useContext } from "react";
import { AppDispatchContext } from "../context/AppProvider";
import { toggleTheme } from "../context/appReducer";

// Subscribes to AppDispatchContext ONLY. `dispatch` from useReducer is stable,
// and memo() blocks re-renders caused by the parent, so state changes
// (theme, active tab, pagination) never re-render this component.
function ThemeToggle() {
    const dispatch = useContext(AppDispatchContext);
    if (typeof dispatch !== "function") {
        throw new Error("ThemeToggle must be used within <AppProvider>");
    }

    return (
        <button
            type="button"
            className="theme-toggle"
            aria-label="Toggle color theme"
            onClick={() => dispatch(toggleTheme())}
        >
            <span className="theme-toggle__icon" aria-hidden="true">◐</span>
            <span aria-hidden="true">Theme</span>
        </button>
    );
}

export default memo(ThemeToggle);
