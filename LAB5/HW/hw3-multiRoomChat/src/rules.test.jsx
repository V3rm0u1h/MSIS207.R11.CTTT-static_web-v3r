import { describe, test, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { appReducer, initialState, toMessage, AppStoreProvider } from "./context/AppStore";
import { ROOMS as CLIENT_ROOMS } from "./lib/rooms";
import ChatComposer from "./components/ChatComposer";

const SRC = "src";
const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
});
const sources = walk(SRC).filter((p) => /\.(jsx?|css)$/.test(p) && !/\.test\./.test(p));
// Strip comments so rule words inside explanations don't count.
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

describe("Project rule 1: zero div-soup", () => {
    test("no <div> or div selector anywhere in client source", () => {
        for (const file of sources) {
            const text = code(readFileSync(file, "utf8"));
            expect(text, file).not.toMatch(/<div[\s>]/);
            if (file.endsWith(".css")) expect(text, file).not.toMatch(/(^|[\s,>+~])div\b/m);
        }
        expect(readFileSync("index.html", "utf8").match(/<div/g)).toHaveLength(1); // only #root
    });
});

describe("Project rule 2: strict typeguards", () => {
    test("toMessage rejects malformed payloads and unknown rooms", () => {
        expect(toMessage(null)).toBeNull();
        expect(toMessage({ _id: "a", roomId: "general", text: "x" })).toBeNull();
        expect(toMessage({ _id: "", roomId: "hen-ho", text: "x" })).toBeNull();
        expect(toMessage({ _id: "a", roomId: "hen-ho", text: "x", role: "root", createdAt: "nope" }))
            .toEqual({ _id: "a", roomId: "hen-ho", text: "x", senderName: "Unknown", role: "member", createdAt: null });
    });
    test("reducer ignores unknown rooms and non-actions", () => {
        expect(appReducer(initialState, { type: "SELECT_ROOM", payload: "general" })).toBe(initialState);
        expect(appReducer(initialState, null)).toBe(initialState);
        expect(appReducer(initialState, { type: "APPEND_MESSAGE", payload: { nope: 1 } })).toBe(initialState);
    });
    test("ChatComposer throws TypeError without an onSend function", () => {
        const spy = console.error;
        console.error = () => {};
        try {
            expect(() => render(<AppStoreProvider><ChatComposer roomLabel="x" /></AppStoreProvider>)).toThrow(TypeError);
        } finally {
            console.error = spy;
        }
    });
});

describe("Project rule 3: XSS-safe rendering", () => {
    test("no innerHTML / dangerouslySetInnerHTML / eval in client source", () => {
        for (const file of sources) {
            expect(code(readFileSync(file, "utf8")), file).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|\beval\(|new Function\(/);
        }
    });
});

describe("Project rule 4: DOM order = data order", () => {
    test("messages are merged by _id and ordered by createdAt regardless of arrival order", () => {
        const at = (s) => `2026-12-01T10:00:${s}.000Z`;
        let state = appReducer(initialState, { type: "APPEND_MESSAGE", payload: { _id: "b", roomId: "appeal-hub", text: "2", createdAt: at("02") } });
        state = appReducer(state, { type: "HISTORY_LOADED", payload: [
            { _id: "a", roomId: "appeal-hub", text: "1", createdAt: at("01") },
            { _id: "b", roomId: "appeal-hub", text: "2", createdAt: at("02") },
            { _id: "c", roomId: "hen-ho", text: "3", createdAt: at("03") }
        ] });
        expect(state.messagesByRoom["appeal-hub"].map((m) => m._id)).toEqual(["a", "b"]);
        expect(state.messagesByRoom["hen-ho"].map((m) => m._id)).toEqual(["c"]);
    });
});

describe("client/server room parity and secret hygiene", () => {
    test("client ROOMS match server/src/lib/rooms.js", async () => {
        const server = await import("../server/src/lib/rooms.js");
        const pick = (r) => ({ id: r.id, label: r.label });
        expect(CLIENT_ROOMS.map(pick)).toEqual(server.ROOMS.map(pick));
    });
    test("no secrets or keys are hardcoded in client source", () => {
        for (const file of sources) {
            const text = readFileSync(file, "utf8");
            expect(text, file).not.toMatch(/AIza[0-9A-Za-z_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|mongodb(\+srv)?:\/\/[^\s"'`]*@/);
        }
    });
    test("CSS uses a @container query at 600px and 44px targets", () => {
        const css = readFileSync("src/styles/app.css", "utf8");
        expect(css).toMatch(/container-type:\s*inline-size/);
        expect(css).toMatch(/@container workspace \(min-width: 600px\)/);
        expect(css).toMatch(/--target:\s*2\.75rem/);
    });
});
