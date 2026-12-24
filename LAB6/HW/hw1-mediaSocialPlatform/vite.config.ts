/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const API = process.env.API_URL ?? "http://127.0.0.1:4221";

export default defineConfig({
    plugins: [react()],
    server: { port: 5221, strictPort: true, proxy: { "/api": API } },
    preview: { port: 5221, strictPort: true, proxy: { "/api": API } },
    test: {
        environment: "jsdom",
        env: { VITE_MEDIA_BASE_URL: "https://cdn.example/evidence" },
        setupFiles: ["src/test/setupTests.ts"],
        include: ["src/**/*.test.{ts,tsx}"]
    }
});
