import { defineConfig } from "@playwright/test";

/**
 * Browser QA: the dev server (development React, so warnings would show),
 * a 375px-wide phone viewport and the installed Microsoft Edge, so no browser
 * download is needed. Port 5177 so it never collides with the other HW apps.
 */
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    use: {
        baseURL: "http://localhost:5177",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: {
        command: "npx vite --port 5177 --strictPort",
        url: "http://localhost:5177",
        reuseExistingServer: true
    }
});
