import { describe, test, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { Play } from "lucide-react";

const root = process.cwd();
const sources = [];
(function walk(dir) {
    for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(jsx?|css)$/.test(f) && !/\.test\./.test(f)) sources.push(p);
    }
})(join(root, "src"));

describe("React 19 UI refactor", () => {
    test("deprecated styled-components / phosphor-react are not dependencies or imports", () => {
        const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        expect(Object.keys(deps)).not.toContain("styled-components");
        expect(Object.keys(deps)).not.toContain("phosphor-react");
        expect(deps["lucide-react"]).toBeTruthy();
        expect(deps.tailwindcss).toBeTruthy();
        expect(deps.react).toMatch(/\^19/);
        const offenders = sources.filter((f) => /styled-components|phosphor-react/.test(readFileSync(f, "utf8")));
        expect(offenders).toEqual([]);
    });

    test("no emoji / unicode glyph icons remain in components", () => {
        const glyphs = /[▶❚◐‹›✊🔇🔊]/u;
        const offenders = sources.filter((f) => f.endsWith(".jsx") && glyphs.test(readFileSync(f, "utf8")));
        expect(offenders).toEqual([]);
    });

    test("CSS Modules use Tailwind via @reference + @apply; no preflight imported", () => {
        const modules = sources.filter((f) => f.endsWith(".module.css"));
        expect(modules.length).toBeGreaterThanOrEqual(3);
        for (const f of modules) {
            const css = readFileSync(f, "utf8");
            expect(css).toMatch(/@reference "\.\.\/styles\/tailwind\.css";/);
            expect(css).toMatch(/@apply /);
        }
        const tw = readFileSync(join(root, "src/styles/tailwind.css"), "utf8");
        expect(tw).toContain('@import "tailwindcss/utilities.css"');
        expect(tw).not.toMatch(/@import\s+"tailwindcss(\/preflight(\.css)?)?"/);
    });

    test("lucide icons render as decorative SVG when aria-hidden", () => {
        const { container } = render(<button aria-label="Play clip"><Play aria-hidden="true" /></button>);
        const svg = container.querySelector("svg");
        expect(svg.getAttribute("aria-hidden")).toBe("true");
    });
});
