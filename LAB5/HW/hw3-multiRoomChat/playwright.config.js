import { defineConfig } from "@playwright/test";

// Production-shaped e2e in the installed Microsoft Edge: the client is built
// (`build:stack`) and served by Express from the same origin as the API, as in
// the deploy. Local stand-ins replace the cloud services: Firebase Auth
// Emulator (:9099), a Pusher-protocol server (:6003) and an in-memory MongoDB
// replica set (change streams). No real keys are involved.
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    workers: 1,
    timeout: 120_000,
    use: {
        baseURL: "http://localhost:4193",
        channel: "msedge",
        viewport: { width: 1280, height: 900 }
    },
    webServer: [
        {
            command: "npm run emulators",
            url: "http://127.0.0.1:9099",
            reuseExistingServer: true,
            timeout: 180_000
        },
        {
            command: "npm run build:stack && npm --prefix server run dev:stack",
            url: "http://localhost:4193/api/v2/health",
            env: { SERVE_CLIENT: "true" },
            reuseExistingServer: true,
            timeout: 180_000
        }
    ]
});
