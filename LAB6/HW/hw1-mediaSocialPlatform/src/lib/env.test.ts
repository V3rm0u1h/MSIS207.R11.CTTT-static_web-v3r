import { describe, expect, it } from "vitest";
import { readFirebaseConfig } from "./env";

const valid = {
    VITE_FIREBASE_API_KEY: "demo-api-key",
    VITE_FIREBASE_AUTH_DOMAIN: "demo-lab6-hw1.firebaseapp.com",
    VITE_FIREBASE_PROJECT_ID: "demo-lab6-hw1",
    VITE_FIREBASE_APP_ID: "demo-app-id"
};

describe("readFirebaseConfig (VITE_ env only)", () => {
    it("parses a complete config", () => {
        expect(readFirebaseConfig({ ...valid, VITE_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9221" })).toEqual({
            apiKey: "demo-api-key",
            authDomain: "demo-lab6-hw1.firebaseapp.com",
            projectId: "demo-lab6-hw1",
            appId: "demo-app-id",
            emulatorHost: "127.0.0.1:9221"
        });
    });

    it("treats an empty emulator host as absent", () => {
        expect(readFirebaseConfig({ ...valid, VITE_FIREBASE_AUTH_EMULATOR_HOST: "" })?.emulatorHost).toBeUndefined();
    });

    it("returns null when a value is missing or malformed (sign-in disabled, no crash)", () => {
        const { VITE_FIREBASE_API_KEY: _omit, ...missing } = valid;
        void _omit;
        expect(readFirebaseConfig(missing)).toBeNull();
        expect(readFirebaseConfig({ ...valid, VITE_FIREBASE_PROJECT_ID: "Bad Project" })).toBeNull();
        expect(readFirebaseConfig({ ...valid, VITE_FIREBASE_AUTH_EMULATOR_HOST: "http://x" })).toBeNull();
    });
});
