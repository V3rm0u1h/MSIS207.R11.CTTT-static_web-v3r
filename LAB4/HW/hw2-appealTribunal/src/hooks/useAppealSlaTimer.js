/**
 * useAppealSlaTimer(deadline, clockOffsetMs) — zero-drift SLA countdown.
 *
 * Evolved from LAB3/HW/pubgArena usePubgAirdropTimer (unchanged there): the
 * remaining time is ALWAYS recomputed from the clock, never decremented:
 *
 *   remainingMs = max(0, deadlineMs − (Date.now() + clockOffsetMs))
 *
 * clockOffsetMs is the system-clock delta (server time − client time). With it
 * every viewer counts down to the same instant even if the device clock is
 * wrong.
 *
 * Upgrade over the 200 ms polling interval of the LAB3 hook: each wake-up is
 * scheduled for the exact moment the displayed second changes
 * (remainingMs % 1000), so the display flips on the boundary instead of up to
 * 200 ms late, and the tab does 1 wake-up per second instead of 5. A late or
 * skipped timer (throttled background tab, sleeping laptop) cannot make the
 * value wrong: the next wake-up re-reads the clock. visibilitychange re-reads
 * it immediately when the tab comes back.
 */
import { useEffect, useState } from "react";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function toEpochMs(deadline) {
    const ms = typeof deadline === "string" ? Date.parse(deadline) : deadline;
    if (typeof ms !== "number" || !Number.isFinite(ms)) {
        throw new TypeError(`useAppealSlaTimer: deadline must be an ISO string or epoch ms, received ${JSON.stringify(deadline)}`);
    }
    return ms;
}

function assertOffset(offset) {
    if (typeof offset !== "number" || !Number.isFinite(offset)) {
        throw new TypeError(`useAppealSlaTimer: clockOffsetMs must be a finite number, received ${JSON.stringify(offset)}`);
    }
    return offset;
}

/** Milliseconds left on the (offset-corrected) clock; never negative. */
export function calcRemainingMs(deadline, clockOffsetMs = 0, nowMs = Date.now()) {
    return Math.max(0, toEpochMs(deadline) - (nowMs + assertOffset(clockOffsetMs)));
}

/** Delay until the displayed whole second changes (1..1000 ms). */
export function msUntilNextSecond(remainingMs) {
    const rest = remainingMs % SECOND;
    return rest === 0 ? SECOND : rest;
}

/**
 * Whole days / hours / minutes / seconds, with a partial second rounded UP.
 * Countdown semantics: "1s" is shown while 0 < remaining ≤ 1000 ms and "0s"
 * only at 0 — the same instant `expired` turns true. Rounding up also makes
 * the shown second change exactly at multiples of 1000 ms, which is when
 * msUntilNextSecond() schedules the wake-up (rounding down would change it
 * 1 ms later and leave the display one whole second stale).
 */
export function splitDuration(ms) {
    const total = Math.max(0, Math.ceil(ms / SECOND)) * SECOND;
    return Object.freeze({
        days: Math.floor(total / DAY),
        hours: Math.floor((total % DAY) / HOUR),
        minutes: Math.floor((total % HOUR) / MINUTE),
        seconds: Math.floor((total % MINUTE) / SECOND)
    });
}

const two = (n) => String(n).padStart(2, "0");

/** "29d 23h 59m 58s" */
export function formatSla(ms) {
    const { days, hours, minutes, seconds } = splitDuration(ms);
    return `${days}d ${two(hours)}h ${two(minutes)}m ${two(seconds)}s`;
}

/** ISO 8601 duration for <time dateTime>, e.g. "P29DT23H59M58S". */
export function isoDuration(ms) {
    const { days, hours, minutes, seconds } = splitDuration(ms);
    return `P${days}DT${hours}H${minutes}M${seconds}S`;
}

export function useAppealSlaTimer(deadline, clockOffsetMs = 0) {
    const deadlineMs = toEpochMs(deadline);
    assertOffset(clockOffsetMs);

    const [remainingMs, setRemainingMs] = useState(() => calcRemainingMs(deadlineMs, clockOffsetMs));

    useEffect(() => {
        let timerId = null;

        const tick = () => {
            timerId = null;
            const next = calcRemainingMs(deadlineMs, clockOffsetMs);
            setRemainingMs(next);
            if (next > 0) timerId = window.setTimeout(tick, msUntilNextSecond(next));
        };

        const onVisible = () => {
            if (document.visibilityState !== "visible") return;
            if (timerId !== null) window.clearTimeout(timerId);
            tick();
        };

        tick(); // sync now: the deadline or offset may have just changed
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            if (timerId !== null) window.clearTimeout(timerId);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [deadlineMs, clockOffsetMs]);

    return { remainingMs, expired: remainingMs === 0, ...splitDuration(remainingMs) };
}

export default useAppealSlaTimer;
