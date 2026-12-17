import { useCallback, useSyncExternalStore } from "react";

// Reads a live flag (paused, muted) straight from the <video> element and
// re-renders on its native events. The element stays the single source of
// truth, so there is no duplicated playback state to keep in sync.
// `events` must be a stable (module-level) array.
export function useMediaFlag(mediaRef, flag, events) {
    const subscribe = useCallback(
        (onChange) => {
            const media = mediaRef.current;
            if (!media) return () => {};
            events.forEach((name) => media.addEventListener(name, onChange));
            return () => events.forEach((name) => media.removeEventListener(name, onChange));
        },
        [mediaRef, events]
    );

    const getSnapshot = () => {
        const media = mediaRef.current;
        return media ? Boolean(media[flag]) : true;
    };

    return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
