import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calcRemainingMs, formatSla, isoDuration, msUntilNextSecond, splitDuration, useAppealSlaTimer } from "./useAppealSlaTimer.js";

const T0 = Date.parse("2026-12-18T00:00:00.000Z");

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
});
afterEach(() => vi.useRealTimers());

describe("pure helpers", () => {
    it("computes from the clock delta, never negative", () => {
        expect(calcRemainingMs(T0 + 5000, 0, T0)).toBe(5000);
        expect(calcRemainingMs(T0 + 5000, 2000, T0)).toBe(3000); // server is 2 s ahead
        expect(calcRemainingMs(T0 - 1, 0, T0)).toBe(0);
        expect(calcRemainingMs("2026-12-18T00:00:10.000Z", 0, T0)).toBe(10_000);
    });

    it("rejects bad input (Rule 2)", () => {
        expect(() => calcRemainingMs("soon")).toThrow(TypeError);
        expect(() => calcRemainingMs(T0, Number.NaN)).toThrow(TypeError);
        expect(() => calcRemainingMs(T0, "0")).toThrow(TypeError);
    });

    it("formats days/hours/minutes/seconds, rounding a partial second UP", () => {
        expect(formatSla(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000)).toBe("2d 03h 04m 05s");
        expect(splitDuration(1500).seconds).toBe(2);
        expect(splitDuration(1).seconds).toBe(1);
        expect(splitDuration(0).seconds).toBe(0);
        expect(isoDuration(61_000)).toBe("P0DT0H1M1S");
    });

    it("wakes exactly on the next whole-second boundary", () => {
        expect(msUntilNextSecond(1500)).toBe(500);
        expect(msUntilNextSecond(1000)).toBe(1000);
        expect(msUntilNextSecond(1)).toBe(1);
    });
});

describe("useAppealSlaTimer", () => {
    it("shows 0 seconds only when expired, and the shown second is always ceil(true remaining)", () => {
        const deadline = T0 + 2500;
        const { result } = renderHook(() => useAppealSlaTimer(deadline));
        // advanceTimersByTime moves BOTH the fake Date and the timer queue
        // (vi.setSystemTime alone would move Date and fire no timer at all).
        for (let t = 0; t <= 3000; t += 50) {
            if (t > 0) act(() => vi.advanceTimersByTime(50));
            const trueRemaining = Math.max(0, deadline - Date.now());
            // Between wake-ups the value may be stale, but never by a whole second.
            expect(result.current.seconds).toBe(Math.ceil(trueRemaining / 1000));
            expect(result.current.seconds === 0).toBe(result.current.expired);
        }
    });

    it("does not drift: blocked timers are corrected by the clock, not by counting ticks", () => {
        const { result } = renderHook(() => useAppealSlaTimer(T0 + 60_000));
        // The main thread was blocked for 10 s: the wall clock jumped while no
        // timer ran (setSystemTime moves Date only). Then ONE late tick fires.
        act(() => vi.setSystemTime(T0 + 10_000));
        act(() => vi.advanceTimersByTime(1000)); // Date is now T0 + 11 s
        // A counter that decrements once per tick would show 59 s here.
        expect(result.current.remainingMs).toBe(49_000);
    });

    it("applies the server clock offset", () => {
        const { result } = renderHook(() => useAppealSlaTimer(T0 + 10_000, 4000));
        expect(result.current.remainingMs).toBe(6000);
    });

    it("re-syncs immediately when the tab becomes visible", () => {
        const { result } = renderHook(() => useAppealSlaTimer(T0 + 60_000));
        vi.setSystemTime(T0 + 30_000); // background tab: no timer ran
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        expect(result.current.remainingMs).toBe(30_000);
    });

    it("stops scheduling once expired and cleans up on unmount", () => {
        const { result, unmount } = renderHook(() => useAppealSlaTimer(T0 + 1000));
        act(() => vi.advanceTimersByTime(1000));
        expect(result.current.expired).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
        const { unmount: unmount2 } = renderHook(() => useAppealSlaTimer(T0 + 60_000));
        expect(vi.getTimerCount()).toBe(1);
        unmount2();
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("throws a TypeError for an invalid deadline", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(() => renderHook(() => useAppealSlaTimer("not a date"))).toThrow(TypeError);
        spy.mockRestore();
    });
});
