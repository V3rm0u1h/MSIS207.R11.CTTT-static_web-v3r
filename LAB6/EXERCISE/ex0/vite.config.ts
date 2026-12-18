/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const API = process.env.API_URL ?? "http://127.0.0.1:4201";

export default defineConfig({
    plugins: [react()],
    server: { port: 5201, strictPort: true, proxy: { "/api": API, "/media": API } },
    preview: { port: 5201, strictPort: true, proxy: { "/api": API, "/media": API } },
    test: {
        environment: "jsdom",
        setupFiles: ["src/test/setupTests.ts"],
        include: ["src/**/*.test.{ts,tsx}"]
    }
});
