import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const SRC = join(ROOT, "src");

function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        return statSync(full).isDirectory() ? walk(full) : [full];
    });
}

/** Strips block and line comments so rules check code, not prose. */
function code(path: string): string {
    return readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const appFiles = walk(SRC).filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes(`${join("src", "test")}`));
const sources = appFiles.map((f) => ({ file: relative(ROOT, f), text: code(f) }));
const html = readFileSync(join(ROOT, "index.html"), "utf8");

function offenders(pattern: RegExp) {
    return sources.filter((s) => pattern.test(s.text)).map((s) => s.file);
}

describe("0.1 legacy purge", () => {
    it("uses createRoot from react-dom/client, never ReactDOM.render/hydrate", () => {
        expect(offenders(/ReactDOM\.(render|hydrate)\b|from ["']react-dom["']/)).toEqual([]);
        expect(code(join(SRC, "main.tsx"))).toMatch(/import \{ createRoot \} from "react-dom\/client"/);
    });

    it("has no obsolete <center> tags", () => {
        expect(offenders(/<center\b/i)).toEqual([]);
        expect(html).not.toMatch(/<center\b/i);
    });

    it("uses only the modular Firebase SDK (no v8 namespace / compat)", () => {
        expect(offenders(/firebase\/compat|from ["']firebase["']|firebase\.(auth|initializeApp)\(/)).toEqual([]);
    });

    it("hardcodes no API secrets: config comes from import.meta.env VITE_ vars", () => {
        expect(offenders(/AIza[0-9A-Za-z_-]{20,}|sk_(live|test)_|-----BEGIN [A-Z ]*PRIVATE KEY/)).toEqual([]);
        expect(offenders(/process\.env/)).toEqual([]);
        expect(code(join(SRC, "lib", "env.ts"))).toMatch(/import\.meta\.env/);
    });

    it("reads env vars by static name, never the whole import.meta.env object (no bulk inlining)", () => {
        expect(offenders(/import\.meta\.env(?!\.)/)).toEqual([]);
    });

    it("never subscribes to auth inside an effect that depends on form state", () => {
        const provider = code(join(SRC, "auth", "AuthProvider.tsx"));
        expect(provider).toMatch(/subscribeToAuth\([\s\S]*?\}, \[\]\);/);
        expect(offenders(/onAuthStateChanged/)).toEqual([join("src", "lib", "firebase.ts")]);
    });

    it("submits forms via onSubmit, not a submit button's onClick", () => {
        expect(offenders(/type="submit"[^>]*onClick|onClick[^>]*type="submit"/)).toEqual([]);
        expect(offenders(/<form[^>]*onSubmit=/)).not.toEqual([]);
    });
});

describe("0.2 upload and feed hygiene", () => {
    it("uses no Node-only form-data package and no manual multipart header", () => {
        expect(offenders(/from ["']form-data["']|require\(["']form-data["']\)/)).toEqual([]);
        expect(offenders(/multipart\/form-data|boundary=/i)).toEqual([]);
        const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { dependencies: Record<string, string> };
        expect(Object.keys(pkg.dependencies)).not.toContain("form-data");
    });

    it("has no console.log in app code and no postDat typo", () => {
        expect(offenders(/console\.log/)).toEqual([]);
        expect(offenders(/\bpostDat\b/)).toEqual([]);
    });

    it("has no clickable non-button elements", () => {
        expect(offenders(/<(?:div|span|li|p|article|section)\b[^>]*\bonClick=/)).toEqual([]);
    });

    it("never refetches the feed from a Pusher handler", () => {
        const hook = code(join(SRC, "feed", "usePusherDelta.ts"));
        expect(hook).not.toMatch(/fetchPosts|fetch\(/);
        expect(hook).toMatch(/channel\.unbind_all\(\)/);
        expect(hook).toMatch(/pusher\.disconnect\(\)/);
    });
});

describe("Sprint 1 contract", () => {
    it("exports the three named components and strictly typed PostProps / StoryProps", () => {
        expect(code(join(SRC, "stories", "StoriesStrip.tsx"))).toMatch(/export function StoriesStrip\b/);
        expect(code(join(SRC, "stories", "StoriesStrip.tsx"))).toMatch(/export interface StoryProps \{/);
        expect(code(join(SRC, "feed", "EvidenceUploadForm.tsx"))).toMatch(/export function EvidenceUploadForm\b/);
        expect(code(join(SRC, "feed", "PostStream.tsx"))).toMatch(/export function PostStream\b/);
        expect(code(join(SRC, "feed", "PostCard.tsx"))).toMatch(/export interface PostProps \{/);
        expect(offenders(/:\s*any\b|as any\b/)).toEqual([]);
    });

    it("every mapped list item has a key", () => {
        for (const { file, text } of sources.filter((s) => s.file.endsWith(".tsx"))) {
            for (const m of text.matchAll(/\.map\(\(([^)]*)\)\s*=>\s*\(?\s*<([A-Za-z]+)([^>]*)>/g)) {
                expect(m[3], `${file}: <${m[2]}> in .map without key`).toMatch(/\bkey=/);
            }
        }
    });
});

describe("Project rules", () => {
    it("Rule 1 — zero div-soup in components and the HTML shell", () => {
        expect(offenders(/<div\b/)).toEqual([]);
        expect(html).not.toMatch(/<div\b/);
    });

    it("Rule 2 — strict typeguards: strict compiler, no any, no suppressed type errors", () => {
        const tsconfig = readFileSync(join(ROOT, "tsconfig.json"), "utf8");
        expect(tsconfig).toMatch(/"strict":\s*true/);
        expect(tsconfig).toMatch(/"noUncheckedIndexedAccess":\s*true/);
        expect(offenders(/\bas any\b|:\s*any\b|<any>|@ts-ignore|@ts-expect-error|@ts-nocheck/)).toEqual([]);
    });

    it("Rule 3 — no innerHTML / dangerouslySetInnerHTML", () => {
        expect(offenders(/innerHTML|dangerouslySetInnerHTML|outerHTML|insertAdjacentHTML/)).toEqual([]);
    });

    it("Rule 4 — single-direction mounting: one createRoot, no imperative DOM insertion or portals", () => {
        expect(offenders(/createRoot\(/)).toEqual([join("src", "main.tsx")]);
        // (FormData/URLSearchParams .append is not DOM insertion, so it is not matched.)
        expect(offenders(/\b(appendChild|insertBefore|replaceChildren|replaceWith|insertAdjacentElement)\(|document\.createElement\(|createPortal/)).toEqual([]);
    });
});
