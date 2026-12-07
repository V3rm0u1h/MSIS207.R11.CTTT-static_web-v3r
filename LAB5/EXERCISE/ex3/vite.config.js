import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const API_TARGET = process.env.API_URL || "http://localhost:4000";

export default defineConfig({
    plugins: [react(), tailwindcss()],
    // Same-origin /api calls in dev and preview; no CORS needed on the API.
    server: { proxy: { "/api": API_TARGET } },
    preview: { proxy: { "/api": API_TARGET } },
    test: {
        environment: "jsdom",
        include: ["src/**/*.test.{js,jsx}"]
    }
});
