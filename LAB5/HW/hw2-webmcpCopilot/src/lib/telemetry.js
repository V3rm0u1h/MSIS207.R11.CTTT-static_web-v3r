// Pure telemetry helpers for the Recoil HUD (Rule 2: strict typeguards).

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

// Review thresholds: below 59 fps the handcam cannot prove frame timing, and
// an audio/video offset beyond ±50 ms is visibly out of sync.
export const FPS_TARGET = 59;
export const SYNC_TOLERANCE_MS = 50;

export function assertTelemetry(value) {
    if (value === null || typeof value !== "object") {
        throw new TypeError("telemetry must be an object");
    }
    const { fps, verticalRecoilDeg, syncOffsetMs } = value;
    if (!isFiniteNumber(fps) || fps <= 0) throw new TypeError("fps must be a positive finite number");
    if (!isFiniteNumber(verticalRecoilDeg)) throw new TypeError("verticalRecoilDeg must be a finite number");
    if (!isFiniteNumber(syncOffsetMs)) throw new TypeError("syncOffsetMs must be a finite number");
    return { fps, verticalRecoilDeg, syncOffsetMs };
}

const signed = (n, digits) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(digits)}`;

/** Display strings and a text status for each metric (never colour alone). */
export function describeTelemetry(value) {
    const { fps, verticalRecoilDeg, syncOffsetMs } = assertTelemetry(value);
    return [
        {
            key: "fps",
            label: "Frame rate",
            value: `${Number.isInteger(fps) ? fps : fps.toFixed(2)} fps`,
            status: fps >= FPS_TARGET ? "ok" : "warn",
            statusText: fps >= FPS_TARGET ? "stable" : "below 60 fps"
        },
        {
            key: "verticalRecoilDeg",
            label: "Vertical recoil",
            value: `${signed(verticalRecoilDeg, 1)}°`,
            status: "info",
            statusText: "per spray"
        },
        {
            key: "syncOffsetMs",
            label: "Sync offset",
            value: `${signed(syncOffsetMs, 0)} ms`,
            status: Math.abs(syncOffsetMs) <= SYNC_TOLERANCE_MS ? "ok" : "warn",
            statusText: Math.abs(syncOffsetMs) <= SYNC_TOLERANCE_MS ? "in sync" : "desync"
        }
    ];
}

/** One line for the decorative marquee. */
export function tickerText(value) {
    return describeTelemetry(value).map((m) => `${m.label} ${m.value}`).join(" · ");
}
