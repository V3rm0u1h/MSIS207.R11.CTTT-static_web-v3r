import { useCallback, useEffect, useRef, useState } from "react";
import { endorseReel } from "../api/reelsApi";

// Server-confirmed endorsement counter for one reel.
// - `count` only ever changes to a value returned by the API ($inc result).
// - A ref blocks re-entry synchronously, so double/triple clicks inside one
//   frame still send a single PATCH; `pending` drives the disabled UI.
// - Failures keep the last confirmed count and expose an error message.
export function useEndorsement(reelId, initialCount) {
    const [count, setCount] = useState(Number.isInteger(initialCount) ? initialCount : 0);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState(null);
    const inFlight = useRef(false);
    const controllerRef = useRef(null);

    useEffect(() => () => controllerRef.current?.abort(), []);

    const endorse = useCallback(async () => {
        if (inFlight.current) return;
        inFlight.current = true;
        setPending(true);
        setError(null);

        const controller = new AbortController();
        controllerRef.current = controller;
        try {
            const reel = await endorseReel(reelId, { signal: controller.signal });
            setCount(reel.endorsements);
        } catch (err) {
            if (err.name !== "AbortError") {
                setError(err.status === 404 ? "This reel no longer exists." : "Endorsement not recorded. Try again.");
            }
        } finally {
            inFlight.current = false;
            if (!controller.signal.aborted) setPending(false);
        }
    }, [reelId]);

    return { count, pending, error, endorse };
}
