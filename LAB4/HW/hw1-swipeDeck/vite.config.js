import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    // Same-origin /api in dev and preview: the Express API (server/) on 4181.
    server: { proxy: { "/api": "http://localhost:4181" } },
    preview: { proxy: { "/api": "http://localhost:4181" } },
    test: {
        environment: "jsdom",
        setupFiles: ["src/setupTests.js"],
        // e2e/ holds the Playwright browser checks (npm run test:e2e).
        include: ["src/**/*.test.{js,jsx}"]
    }
});
