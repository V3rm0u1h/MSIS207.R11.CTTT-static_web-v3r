import { defineConfig } from "@playwright/test";

// Full-stack browser QA in the installed Microsoft Edge at a 375px phone
// viewport: the Express API on a throwaway in-memory MongoDB (4192) and
// Vite (5192), which proxies /api to it.
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    workers: 1,
    use: {
        baseURL: "http://localhost:5192",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: [
        {
            command: "npm --prefix server run dev:memory",
            url: "http://localhost:4192/api/v2/health",
            reuseExistingServer: true,
            timeout: 120_000
        },
        {
            command: "npx vite --port 5192 --strictPort",
            url: "http://localhost:5192",
            reuseExistingServer: true
        }
    ]
});
