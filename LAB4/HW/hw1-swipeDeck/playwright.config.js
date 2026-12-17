import { defineConfig } from "@playwright/test";

/**
 * Browser QA in the installed Microsoft Edge (no browser download), on a
 * 375px phone viewport. Port 5181 so it never collides with the other apps.
 */
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    use: {
        baseURL: "http://localhost:5181",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: {
        command: "npx vite --port 5181 --strictPort",
        url: "http://localhost:5181",
        reuseExistingServer: true
    }
});
