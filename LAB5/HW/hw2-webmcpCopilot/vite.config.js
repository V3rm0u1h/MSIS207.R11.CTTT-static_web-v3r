import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Express 5 API (server/) on 4192; Vite dev on 5192. Same-origin /api calls
// in dev and preview, so the API needs no CORS.
const API_TARGET = process.env.API_URL || "http://localhost:4192";

export default defineConfig({
    plugins: [react()],
    server: { port: 5192, strictPort: true, proxy: { "/api": API_TARGET } },
    preview: { port: 5192, strictPort: true, proxy: { "/api": API_TARGET } },
    test: {
        environment: "jsdom",
        setupFiles: ["src/setupTests.js"],
        include: ["src/**/*.test.{js,jsx}"]
    }
});
