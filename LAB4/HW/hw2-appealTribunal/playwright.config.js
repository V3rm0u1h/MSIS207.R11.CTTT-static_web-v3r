import { defineConfig } from "@playwright/test";

/**
 * Full-stack browser QA in the installed Microsoft Edge, 375px viewport:
 * the Express API (server/, port 4182, in-memory store) and Vite on 5173,
 * which proxies /api to it.
 */
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    use: {
        baseURL: "http://localhost:5173",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: [
        {
            command: "npm --prefix server start",
            url: "http://localhost:4182/api/time",
            reuseExistingServer: true
        },
        {
            command: "npx vite --port 5173 --strictPort",
            url: "http://localhost:5173",
            reuseExistingServer: true
        }
    ]
});
