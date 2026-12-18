// @vitest-environment node
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Sprint 2: zero bundle leaks", () => {
    it("a production build with canary secrets in the environment ships none of them", () => {
        const root = join(import.meta.dirname, "..", "..");
        const run = spawnSync(process.execPath, [join(root, "scripts", "check-bundle-secrets.mjs")], { cwd: root, encoding: "utf8", timeout: 120_000 });
        expect(run.stderr).toBe("");
        expect(run.status).toBe(0);
        expect(run.stdout).toMatch(/Bundle secret leak check passed/);
    }, 120_000);
});
