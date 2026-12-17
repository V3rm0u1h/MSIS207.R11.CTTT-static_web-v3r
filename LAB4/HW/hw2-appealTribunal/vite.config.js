import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    // 5173 is the origin the API's CORS contract allows (slide 27).
    // /api goes to the Express API (server/, port 4182).
    server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:4182" } },
    test: {
        environment: "jsdom",
        setupFiles: ["src/setupTests.js"],
        include: ["src/**/*.test.{js,jsx}"]
    }
});
