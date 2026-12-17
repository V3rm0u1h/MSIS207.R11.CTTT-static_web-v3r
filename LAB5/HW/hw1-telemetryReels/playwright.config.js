import { defineConfig } from "@playwright/test";

// Full-stack browser QA in the installed Microsoft Edge at a 375px phone
// viewport: the Express API on a throwaway in-memory MongoDB (4191) and
// Vite (5191), which proxies /api to it.
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    workers: 1,
    use: {
        baseURL: "http://localhost:5191",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: [
        {
            command: "npm --prefix server run dev:memory",
            url: "http://localhost:4191/api/v2/health",
            reuseExistingServer: true,
            timeout: 120_000
        },
        {
            command: "npx vite --port 5191 --strictPort",
            url: "http://localhost:5191",
            reuseExistingServer: true
        }
    ]
});
