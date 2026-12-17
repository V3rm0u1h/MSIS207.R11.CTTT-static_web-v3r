import { defineConfig } from "@playwright/test";

/**
 * Full-stack browser QA in the installed Microsoft Edge, 375px phone viewport.
 * Two servers: the Express API on a throwaway in-memory MongoDB (port 4181)
 * and Vite (5181), which proxies /api to it. Each test gets a fresh browser
 * context, so a fresh localStorage, so its own server session.
 */
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    use: {
        baseURL: "http://localhost:5181",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: [
        {
            command: "npm --prefix server run dev:memory",
            url: "http://localhost:4181/api/health",
            reuseExistingServer: true,
            timeout: 120_000
        },
        {
            command: "npx vite --port 5181 --strictPort",
            url: "http://localhost:5181",
            reuseExistingServer: true
        }
    ]
});
