import { describe, test, expect, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const auth = vi.hoisted(() => ({ value: { getIdToken: async () => "t" } }));
vi.mock("../context/AuthProvider", () => ({ useAuth: () => auth.value }));

import { useSupportMessageMcp } from "./useSupportMessageMcp";

afterEach(() => { delete navigator.modelContext; });

describe("useSupportMessageMcp", () => {
    test("registers sendSupportMessage (readOnlyHint false) once and unregisters on unmount", () => {
        const mc = { registerTool: vi.fn(), unregisterTool: vi.fn() };
        Object.defineProperty(navigator, "modelContext", { value: mc, configurable: true });
        const { rerender, unmount } = renderHook(() => useSupportMessageMcp());
        rerender();
        expect(mc.registerTool).toHaveBeenCalledTimes(1);
        expect(mc.registerTool.mock.calls[0][0]).toMatchObject({ name: "sendSupportMessage", readOnlyHint: false });
        unmount();
        expect(mc.unregisterTool).toHaveBeenCalledWith("sendSupportMessage");
    });

    test("no-op without navigator.modelContext", () => {
        const { unmount } = renderHook(() => useSupportMessageMcp());
        expect(() => unmount()).not.toThrow();
    });
});
