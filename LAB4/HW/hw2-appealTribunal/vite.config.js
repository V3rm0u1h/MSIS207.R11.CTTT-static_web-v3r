import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    // 5173 is the origin the API's CORS contract allows (slide 27).
    server: { port: 5173, strictPort: true },
    test: {
        environment: "jsdom",
        setupFiles: ["src/setupTests.js"],
        include: ["src/**/*.test.{js,jsx}"]
    }
});
