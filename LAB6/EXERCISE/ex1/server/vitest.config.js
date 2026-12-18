import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        environment: "node",
        include: ["tests/**/*.test.js"],
        // First run downloads the mongod binary for mongodb-memory-server.
        hookTimeout: 120_000,
        testTimeout: 20_000
    }
});
