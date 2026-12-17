import { defineConfig } from "@playwright/test";

/** Browser QA in the installed Microsoft Edge, 375px phone viewport (port 5183). */
export default defineConfig({
    testDir: "e2e",
    reporter: "list",
    use: {
        baseURL: "http://localhost:5183",
        channel: "msedge",
        viewport: { width: 375, height: 812 }
    },
    webServer: {
        command: "npx vite --port 5183 --strictPort",
        url: "http://localhost:5183",
        reuseExistingServer: true
    }
});
