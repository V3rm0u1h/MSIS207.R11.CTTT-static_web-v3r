import { createContext, useContext, useReducer } from "react";
import { ROOMS, isRoomId } from "../lib/rooms";

// Split state/dispatch contexts (slide 23 pattern, reused by slide 26's
// useRealtimeRoom, which needs only the stable dispatch).
const AppStateContext = createContext(null);
const AppDispatchContext = createContext(null);

export const initialState = Object.freeze({
    activeRoom: ROOMS[0].id,
    drawerOpen: false,
    messagesByRoom: Object.freeze(Object.fromEntries(ROOMS.map((r) => [r.id, Object.freeze([])])))
});

// Rule 2: broadcast or API payloads are validated before they reach state.
export function toMessage(data) {
    if (data === null || typeof data !== "object") return null;
    const { _id, roomId, text, senderName, role, createdAt } = data;
    if (typeof _id !== "string" || _id === "" || !isRoomId(roomId) || typeof text !== "string" || text === "") return null;
    const created = typeof createdAt === "string" && !Number.isNaN(Date.parse(createdAt)) ? createdAt : null;
    return {
        _id,
        roomId,
        text,
        senderName: typeof senderName === "string" && senderName.trim() ? senderName : "Unknown",
        role: role === "moderator" || role === "admin" ? role : "member",
        createdAt: created
    };
}

// Merge by _id: history and live events may overlap; order by createdAt.
function mergeInto(list, incoming) {
    const byId = new Map(list.map((m) => [m._id, m]));
    for (const m of incoming) byId.set(m._id, m);
    return [...byId.values()].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
}

export function appReducer(state, action) {
    if (action === null || typeof action !== "object" || typeof action.type !== "string") return state;
    switch (action.type) {
        case "SELECT_ROOM":
            return isRoomId(action.payload) ? { ...state, activeRoom: action.payload, drawerOpen: false } : state;
        case "TOGGLE_DRAWER":
            return { ...state, drawerOpen: !state.drawerOpen };
        case "CLOSE_DRAWER":
            return state.drawerOpen ? { ...state, drawerOpen: false } : state;
        case "APPEND_MESSAGE":
        case "HISTORY_LOADED": {
            const items = (Array.isArray(action.payload) ? action.payload : [action.payload]).map(toMessage).filter(Boolean);
            if (items.length === 0) return state;
            const next = { ...state.messagesByRoom };
            for (const roomId of new Set(items.map((m) => m.roomId))) {
                next[roomId] = mergeInto(next[roomId], items.filter((m) => m.roomId === roomId));
            }
            return { ...state, messagesByRoom: next };
        }
        default:
            return state;
    }
}

export function AppStoreProvider({ children, initial = initialState }) {
    const [state, dispatch] = useReducer(appReducer, initial);
    return (
        <AppDispatchContext.Provider value={dispatch}>
            <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
        </AppDispatchContext.Provider>
    );
}

export function useAppState() {
    const value = useContext(AppStateContext);
    if (value === null) throw new Error("useAppState must be used within <AppStoreProvider>");
    return value;
}

export function useAppDispatch() {
    const value = useContext(AppDispatchContext);
    if (value === null) throw new Error("useAppDispatch must be used within <AppStoreProvider>");
    return value;
}
