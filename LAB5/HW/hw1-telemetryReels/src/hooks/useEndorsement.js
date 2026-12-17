import { useCallback, useEffect, useRef, useState } from "react";
import { endorseReel } from "../api/reelsApi";

// Server-confirmed petition signature for one reel.
// - `count` and `signed` only ever change to values returned by the API.
// - A ref blocks re-entry synchronously, so a double click inside one frame
//   still sends a single PATCH; `pending` drives the busy UI.
// - 409 (already signed) is a success state, not an error.
export function useEndorsement(reelId, initialCount, initialSigned = false, onConfirmed) {
    const [count, setCount] = useState(Number.isInteger(initialCount) ? initialCount : 0);
    const [signed, setSigned] = useState(initialSigned === true);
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
            const { reel } = await endorseReel(reelId, { signal: controller.signal });
            setCount(reel.endorsements);
            setSigned(true);
            onConfirmed?.(reel);
        } catch (err) {
            if (err.name !== "AbortError") {
                setError(err.status === 404 ? "This reel no longer exists." : "Endorsement not recorded. Try again.");
            }
        } finally {
            inFlight.current = false;
            if (!controller.signal.aborted) setPending(false);
        }
    }, [reelId, onConfirmed]);

    return { count, signed, pending, error, endorse };
}
