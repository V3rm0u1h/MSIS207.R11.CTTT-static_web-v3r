import { createContext, useContext, useEffect, useState } from "react";

/**
 * Measures the system-clock delta once per app load:
 *   offsetMs = serverNow − (t0 + t1) / 2
 * where t0/t1 are the client clock just before and after GET /api/time (the
 * midpoint cancels a symmetric network delay, as NTP does). Until the answer
 * arrives — or if the API is down — the device clock is used (offset 0).
 */
const ServerClockContext = createContext(Object.freeze({ offsetMs: 0, status: "device" }));

export function measureOffset(serverNow, t0, t1) {
    for (const value of [serverNow, t0, t1]) {
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new TypeError("measureOffset needs three finite numbers");
        }
    }
    if (t1 < t0) throw new TypeError("t1 must not be before t0");
    return Math.round(serverNow - (t0 + t1) / 2);
}

export function ServerClockProvider({ children }) {
    const [clock, setClock] = useState({ offsetMs: 0, status: "device" });

    useEffect(() => {
        const controller = new AbortController();
        (async () => {
            try {
                const t0 = Date.now();
                const res = await fetch("/api/time", { signal: controller.signal, cache: "no-store" });
                const body = res.ok ? await res.json() : null;
                const t1 = Date.now();
                if (controller.signal.aborted) return;
                if (typeof body?.now !== "number") throw new Error("Malformed /api/time response");
                setClock({ offsetMs: measureOffset(body.now, t0, t1), status: "server" });
            } catch {
                // Keep the device clock: the countdown still works, just unsynced.
            }
        })();
        return () => controller.abort();
    }, []);

    return <ServerClockContext.Provider value={clock}>{children}</ServerClockContext.Provider>;
}

export const useServerClock = () => useContext(ServerClockContext);
