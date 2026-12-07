import { createContext, useContext, useReducer } from "react";
import { appReducer, initialState } from "./appReducer";

// Split contexts: components that only dispatch never re-render on state changes.
// The dispatch value is the stable function from useReducer, so AppDispatchContext
// consumers are never notified. State is never mirrored into local state or
// synced via useEffect; consumers read it straight from AppStateContext.
export const AppStateContext = createContext(null);
export const AppDispatchContext = createContext(null);

AppStateContext.displayName = "AppStateContext";
AppDispatchContext.displayName = "AppDispatchContext";

export function AppProvider({ children }) {
    const [state, dispatch] = useReducer(appReducer, initialState);

    return (
        <AppDispatchContext.Provider value={dispatch}>
            <AppStateContext.Provider value={state}>
                {children}
            </AppStateContext.Provider>
        </AppDispatchContext.Provider>
    );
}

export function useAppState() {
    const state = useContext(AppStateContext);
    if (state === null) {
        throw new Error("useAppState must be used within <AppProvider>");
    }
    return state;
}

export function useAppDispatch() {
    const dispatch = useContext(AppDispatchContext);
    if (dispatch === null) {
        throw new Error("useAppDispatch must be used within <AppProvider>");
    }
    return dispatch;
}
