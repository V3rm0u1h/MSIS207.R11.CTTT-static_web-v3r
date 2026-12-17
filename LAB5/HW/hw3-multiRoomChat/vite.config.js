import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Vite 5193, API 4193. `--mode stack` loads .env.stack (local Pusher server,
// Firebase Auth Emulator); a real deploy builds with real VITE_* values.
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const apiTarget = process.env.API_URL || env.API_URL || "http://localhost:4193";
    // The local Pusher-protocol server needs ws://host:port; swap in a thin
    // wrapper for pusher-js. Real Pusher (no VITE_PUSHER_HOST) uses the package.
    const localPusher = Boolean(env.VITE_PUSHER_HOST);

    return {
        plugins: [react()],
        resolve: {
            alias: localPusher
                ? [{ find: /^pusher-js$/, replacement: fileURLToPath(new URL("./src/lib/pusherLocal.js", import.meta.url)) }]
                : []
        },
        server: { port: 5193, strictPort: true, proxy: { "/api": apiTarget } },
        preview: { port: 5193, strictPort: true, proxy: { "/api": apiTarget } },
        test: {
            environment: "jsdom",
            setupFiles: ["src/setupTests.js"],
            include: ["src/**/*.test.{js,jsx}"]
        }
    };
});
