import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const apiTarget = process.env.API_URL || env.API_URL || "http://localhost:4000";
    // Local Pusher-protocol server (dev stack only; never in production builds).
    const localPusher = mode !== "production" && Boolean(env.VITE_PUSHER_HOST);

    return {
        plugins: [react(), tailwindcss()],
        resolve: {
            alias: localPusher
                ? [{ find: /^pusher-js$/, replacement: fileURLToPath(new URL("./src/lib/pusherLocal.js", import.meta.url)) }]
                : []
        },
        // Same-origin /api calls in dev and preview; no CORS needed on the API.
        server: { proxy: { "/api": apiTarget } },
        preview: { proxy: { "/api": apiTarget } },
        test: {
            environment: "jsdom",
            include: ["src/**/*.test.{js,jsx}"]
        }
    };
});
