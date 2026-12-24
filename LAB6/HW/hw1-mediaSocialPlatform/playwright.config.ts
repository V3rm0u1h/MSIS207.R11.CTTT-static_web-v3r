import { defineConfig } from "@playwright/test";

/**
 * E2E in the installed Microsoft Edge against local stand-ins: Firebase Auth
 * Emulator (127.0.0.1:9221, project demo-lab6-hw1), the API dev stack (:4221,
 * in-memory MongoDB) and a local Pusher-protocol server (:6221).
 * No real Firebase/Pusher project or key is used.
 */
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    workers: 1,
    timeout: 60_000,
    use: {
        baseURL: "http://localhost:5221",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: [
        {
            command: "npm run emulators",
            url: "http://127.0.0.1:9221",
            reuseExistingServer: true,
            timeout: 180_000
        },
        {
            command: "npm --prefix server run dev:stack",
            url: "http://127.0.0.1:4221/api/health",
            reuseExistingServer: true,
            timeout: 120_000
        },
        {
            command: "npm run dev:stack",
            url: "http://localhost:5221",
            reuseExistingServer: true,
            timeout: 60_000
        }
    ]
});
