/**
 * Lighthouse audit of the production-shaped build (HW3 target: accessibility >= 95).
 *
 *   npm run lighthouse
 *
 * Builds the client (`build:stack`), starts the API with SERVE_CLIENT=true so
 * Express serves dist/ with its CSP (same as the deploy), audits
 * http://localhost:4193/ with the local Lighthouse in headless Edge/Chrome
 * (mobile profile), writes lighthouse/report.report.{html,json} and
 * lighthouse/summary.json, and exits non-zero if accessibility < 95.
 * Adapted from LAB3/HW/drumKit/scripts/lighthouse.mjs.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const URL = "http://localhost:4193/";
const HEALTH = "http://localhost:4193/api/v2/health";
const OUT_DIR = "lighthouse";
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"];
const A11Y_MIN = 95;
const win = process.platform === "win32";

function findBrowser() {
    if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
    return [
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/usr/bin/google-chrome",
        "/usr/bin/microsoft-edge"
    ].find((path) => existsSync(path));
}

function run(command, args, env = process.env) {
    const result = spawnSync(command, args, { stdio: "inherit", shell: win, env });
    if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

async function up(url) {
    try { return (await fetch(url)).ok; } catch { return false; }
}

async function waitFor(url, attempts = 300) {
    for (let n = 0; n < attempts; n += 1) {
        if (await up(url)) return;
        await sleep(200);
    }
    throw new Error(`${url} did not come up`);
}

const browser = findBrowser();
if (!browser) {
    console.error("No Chromium-based browser found; set CHROME_PATH.");
    process.exit(2);
}
if (await up(HEALTH)) {
    console.error("Port 4193 is busy: stop the running stack first so the fresh build is audited.");
    process.exit(2);
}

run("npm", ["run", "build:stack"]);
mkdirSync(OUT_DIR, { recursive: true });
const server = spawn("npm", ["--prefix", "server", "run", "dev:stack"], {
    stdio: "ignore",
    shell: win,
    env: { ...process.env, SERVE_CLIENT: "true" }
});

try {
    await waitFor(HEALTH);
    run("npx", [
        "lighthouse", URL,
        "--quiet",
        "--chrome-flags=--headless=new --no-sandbox",
        "--only-categories=" + CATEGORIES.join(","),
        "--output=html", "--output=json",
        `--output-path=${OUT_DIR}/report`
    ], { ...process.env, CHROME_PATH: browser });
} finally {
    // Kill the whole tree first: on Windows npm runs through a shell, and
    // killing the shell first orphans the node server (taskkill /T can no
    // longer walk from a dead parent).
    if (win) spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else server.kill();
}

const report = JSON.parse(readFileSync(`${OUT_DIR}/report.report.json`, "utf8"));
const scores = Object.fromEntries(CATEGORIES.map((id) => [id, Math.round(report.categories[id].score * 100)]));
const summary = {
    url: URL,
    fetchedAt: report.fetchTime,
    lighthouseVersion: report.lighthouseVersion,
    formFactor: report.configSettings.formFactor,
    scores,
    accessibilityTarget: A11Y_MIN,
    failedAudits: Object.values(report.audits)
        .filter((a) => a.score !== null && a.score < 1 && a.scoreDisplayMode !== "informative" && a.scoreDisplayMode !== "notApplicable")
        .map((a) => ({ id: a.id, title: a.title, score: a.score }))
};
writeFileSync(`${OUT_DIR}/summary.json`, JSON.stringify(summary, null, 2) + "\n");

console.log("\nLighthouse scores:");
for (const [id, score] of Object.entries(scores)) console.log(`  ${id.padEnd(16)} ${score}`);
console.log(`\nFull report: ${OUT_DIR}/report.report.html`);
process.exit(scores.accessibility >= A11Y_MIN ? 0 : 1);
