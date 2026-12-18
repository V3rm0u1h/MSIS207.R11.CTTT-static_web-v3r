/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    server: { port: 5201, strictPort: true },
    preview: { port: 5201, strictPort: true },
    test: {
        environment: "jsdom",
        setupFiles: ["src/test/setupTests.ts"],
        include: ["src/**/*.test.{ts,tsx}"]
    }
});
