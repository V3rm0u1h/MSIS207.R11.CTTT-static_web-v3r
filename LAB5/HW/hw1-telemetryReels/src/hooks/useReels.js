import { useCallback, useEffect, useState } from "react";
import { fetchReels } from "../api/reelsApi";

// Loads the reel feed from the API. The effect only synchronises with an
// external system (the network) and aborts on unmount / reload.
export function useReels() {
    const [state, setState] = useState({ status: "loading", reels: [], error: null });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        fetchReels({ signal: controller.signal })
            .then((reels) => setState({ status: "ready", reels, error: null }))
            .catch((error) => {
                if (error.name !== "AbortError") {
                    setState({ status: "error", reels: [], error: error.message });
                }
            });
        return () => controller.abort();
    }, [attempt]);

    const reload = useCallback(() => {
        setState({ status: "loading", reels: [], error: null });
        setAttempt((n) => n + 1);
    }, []);

    return { ...state, reload };
}
