import { createContext, useContext, useEffect, useReducer } from "react";
import { appReducer, initialState } from "./appReducer";

// Split contexts: components that only dispatch never re-render on state changes.
// The dispatch value is the stable function from useReducer, so AppDispatchContext
// consumers are never notified. Consumers read state straight from
// AppStateContext; the only effects sync it out to <html> attributes.
export const AppStateContext = createContext(null);
export const AppDispatchContext = createContext(null);

AppStateContext.displayName = "AppStateContext";
AppDispatchContext.displayName = "AppDispatchContext";

export function AppProvider({ children }) {
    const [state, dispatch] = useReducer(appReducer, initialState);

    // dataset sync (slide 23): binds the document theme and immersive view
    // to state without re-mounting the context tree.
    useEffect(() => {
        document.documentElement.dataset.theme = state.theme;
    }, [state.theme]);

    useEffect(() => {
        document.documentElement.dataset.view = state.activeTab;
    }, [state.activeTab]);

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
