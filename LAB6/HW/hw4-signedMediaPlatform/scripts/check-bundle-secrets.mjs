// Sprint 2 gate: "zero bundle leaks of the R2 / Cloudinary secret".
// Builds the client with canary values in every server-only secret variable
// (as a CI or developer shell would have them), then scans every emitted file
// for the canaries and for well-known secret shapes. Exit 1 on any hit.
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SECRET_VARS = [
    "S3_SECRET_ACCESS_KEY",
    "R2_SECRET_ACCESS_KEY",
    "CLOUDINARY_API_SECRET",
    "CLOUDINARY_URL",
    "PUSHER_SECRET",
    "FIREBASE_PRIVATE_KEY",
    "MONGODB_URI"
];
const PATTERNS = [
    [/AKIA[0-9A-Z]{16}/, "AWS access key id"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "PEM private key"],
    [/cloudinary:\/\/\d+:[^@\s"']+@/, "Cloudinary URL with secret"],
    [/mongodb(\+srv)?:\/\/[^\s"']*:[^\s"']*@/, "MongoDB URI with password"],
    [/local-secret-key|local-secret\b/, "dev-stack server secret"]
];

async function walk(dir) {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        out.push(...(entry.isDirectory() ? await walk(full) : [full]));
    }
    return out;
}

// A VITE_-prefixed name is public by definition: refuse secret-looking ones.
const envFindings = [];
for (const name of (await readdir(ROOT)).filter((n) => n.startsWith(".env"))) {
    const text = await readFile(join(ROOT, name), "utf8");
    for (const m of text.matchAll(/^\s*(VITE_[A-Z0-9_]*(?:SECRET|PRIVATE|PASSWORD|TOKEN)[A-Z0-9_]*)\s*=/gm)) envFindings.push(`${name}: ${m[1]} would be shipped to browsers`);
}

const canaries = Object.fromEntries(SECRET_VARS.map((name) => [name, `canary-${name.toLowerCase()}-${randomBytes(8).toString("hex")}`]));
Object.assign(process.env, canaries);
const outDir = await mkdtemp(join(tmpdir(), "lab6-bundle-"));
try {
    await build({ root: ROOT, mode: process.env.BUNDLE_MODE || "stack", logLevel: "silent", build: { outDir, emptyOutDir: true } });
    const findings = [...envFindings];
    const files = await walk(outDir);
    for (const file of files) {
        const text = await readFile(file, "utf8");
        for (const [name, value] of Object.entries(canaries)) if (text.includes(value)) findings.push(`${relative(outDir, file)}: value of ${name}`);
        for (const [re, label] of PATTERNS) if (re.test(text)) findings.push(`${relative(outDir, file)}: ${label}`);
        for (const name of SECRET_VARS) if (text.includes(name)) findings.push(`${relative(outDir, file)}: name ${name}`);
    }
    if (findings.length > 0) {
        console.error(`Bundle secret leak check FAILED (${findings.length}):\n  ${findings.join("\n  ")}`);
        process.exitCode = 1;
    } else {
        console.log(`Bundle secret leak check passed: ${files.length} files, ${SECRET_VARS.length} canaries, ${PATTERNS.length} patterns.`);
    }
} finally {
    await rm(outDir, { recursive: true, force: true });
}
