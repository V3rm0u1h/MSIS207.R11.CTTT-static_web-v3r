import { useCallback, useEffect, useRef } from "react";
import { fetchReels } from "../api/reelsApi";
import { useAppDispatch, useAppState } from "../context/AppProvider";
import { ActionTypes, setFilter } from "../context/appReducer";

// Loads the evidence list once (the only effect: syncing with the network,
// aborted on unmount or retry). Filtering itself is derived in render.
export function useEvidenceLoader() {
    const dispatch = useAppDispatch();
    const { evidenceStatus } = useAppState();
    const isLoading = evidenceStatus === "loading";

    useEffect(() => {
        if (!isLoading) return undefined;
        const controller = new AbortController();
        fetchReels({ signal: controller.signal })
            .then((reels) => dispatch({ type: ActionTypes.EVIDENCE_LOADED, payload: reels }))
            .catch((error) => {
                if (error.name !== "AbortError") dispatch({ type: ActionTypes.EVIDENCE_FAILED, payload: error.message });
            });
        return () => controller.abort();
    }, [isLoading, dispatch]);

    return useCallback(() => dispatch({ type: ActionTypes.EVIDENCE_LOADING }), [dispatch]);
}

// Filter change handler. The visible list updates instantly from memory
// (selectFiltered); in the same event it refreshes that slice's counts from
// the API. A newer filter aborts the older request, so a slow stale answer
// can never land after a fast fresh one.
export function useFilterActions() {
    const dispatch = useAppDispatch();
    const state = useAppState();
    const controllerRef = useRef(null);
    const { filterTag, filterStage } = state;

    useEffect(() => () => controllerRef.current?.abort(), []);

    return useCallback(
        (change) => {
            const next = { filterTag, filterStage, ...change };
            if (next.filterTag === filterTag && next.filterStage === filterStage) return;
            dispatch(setFilter(change));

            controllerRef.current?.abort();
            const controller = new AbortController();
            controllerRef.current = controller;
            fetchReels({ player: next.filterTag, stage: next.filterStage, signal: controller.signal })
                .then((reels) => dispatch({ type: ActionTypes.EVIDENCE_MERGED, payload: reels }))
                .catch(() => {
                    // Aborted or failed refresh: the in-memory list stays valid.
                });
        },
        [dispatch, filterTag, filterStage]
    );
}
