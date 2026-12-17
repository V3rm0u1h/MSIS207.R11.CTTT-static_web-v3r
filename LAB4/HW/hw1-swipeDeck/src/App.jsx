import SwipeDeck from "./components/SwipeDeck.jsx";
import SyncStatus from "./components/SyncStatus.jsx";
import { usePersistentDeck } from "./hooks/usePersistentDeck.js";

/**
 * Full-stack shell: loads the deck + saved undo stack from the Express API
 * (or falls back to the bundled deck offline) and mirrors swipes back to it.
 */
export default function App({ api }) {
    const { load, sync, onSwipe, onUndo, reset, resync } = usePersistentDeck(api);

    if (load.status === "loading") {
        return (
            <p className="app-loading" role="status">
                Đang tải bộ bài…
            </p>
        );
    }

    return (
        <>
            <SyncStatus load={load} sync={sync} onReset={reset} onResync={resync} />
            <SwipeDeck
                // A new load attempt remounts the deck with the server's state.
                key={load.attempt}
                cards={load.cards}
                initialState={load.initialState}
                onSwipe={onSwipe}
                onUndo={onUndo}
            />
        </>
    );
}
