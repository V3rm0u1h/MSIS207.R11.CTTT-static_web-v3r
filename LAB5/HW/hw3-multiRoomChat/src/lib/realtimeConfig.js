// Realtime settings come only from Vite env variables (never hardcoded).
// Read lazily so tests and env changes are honoured.
export function isRealtimeConfigured() {
    const key = import.meta.env.VITE_PUSHER_KEY;
    const cluster = import.meta.env.VITE_PUSHER_CLUSTER;
    return typeof key === "string" && key.trim() !== "" && typeof cluster === "string" && cluster.trim() !== "";
}
