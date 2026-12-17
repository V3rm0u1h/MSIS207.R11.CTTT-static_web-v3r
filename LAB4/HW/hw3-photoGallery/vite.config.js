import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    server: { port: 5183, strictPort: true },
    test: {
        environment: "jsdom",
        setupFiles: ["src/setupTests.js"],
        include: ["src/**/*.test.{js,jsx}"]
    }
});
