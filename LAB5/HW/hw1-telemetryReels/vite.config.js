import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Express 5 API (server/) on 4191; Vite dev on 5191. Same-origin /api calls
// in dev and preview, so the API needs no CORS.
const API_TARGET = process.env.API_URL || "http://localhost:4191";

export default defineConfig({
    plugins: [react()],
    server: { port: 5191, strictPort: true, proxy: { "/api": API_TARGET } },
    preview: { port: 5191, strictPort: true, proxy: { "/api": API_TARGET } },
    test: {
        environment: "jsdom",
        setupFiles: ["src/setupTests.js"],
        include: ["src/**/*.test.{js,jsx}"]
    }
});
