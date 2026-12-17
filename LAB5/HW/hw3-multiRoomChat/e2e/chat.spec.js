import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const EMULATOR = "http://127.0.0.1:9099";
const STATS = "http://127.0.0.1:6003/stats";
const RUN = Date.now().toString(36); // history persists while the stack runs
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Emulator account for a second, third... participant who posts over REST.
async function emulatorUser(request, name) {
    const res = await request.post(`${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
        data: { email: `${name.toLowerCase()}.${RUN}@example.com`, password: "secret-e2e", displayName: name, returnSecureToken: true }
    });
    expect(res.ok()).toBeTruthy();
    return (await res.json()).idToken;
}

async function post(request, token, roomId, text) {
    const res = await request.post(`/api/v2/rooms/${roomId}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { text }
    });
    expect(res.status(), text).toBe(201);
}

async function signInWithPopup(page, name) {
    const [popup] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Sign in with Google" }).click()
    ]);
    await popup.waitForLoadState("networkidle");
    await popup.getByRole("button", { name: /Add new account/ }).click();
    await popup.locator("#email-input").fill(`${name.split(" ")[0].toLowerCase()}.${RUN}@example.com`);
    await popup.locator("#display-name-input").fill(name);
    await popup.locator("#sign-in").click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 15_000 });
}

async function smallTargets(page) {
    return page.evaluate(() =>
        [...document.querySelectorAll("button, textarea, summary, .brief a")]
            .filter((el) => el.checkVisibility())
            .filter((el) => { const r = el.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
            .map((el) => el.textContent.trim() || el.getAttribute("aria-label") || el.tagName));
}

test.describe.configure({ mode: "serial" });

test("Bearer guard: 401 without or with an invalid token, never 5xx; unknown room 404", async ({ request }) => {
    expect((await request.get("/api/v2/rooms/appeal-hub/messages")).status()).toBe(401);
    expect((await request.get("/api/v2/rooms/appeal-hub/messages", { headers: { Authorization: "Bearer not.a.token" } })).status()).toBe(401);
    expect((await request.post("/api/v2/rooms/hen-ho/messages", { data: { text: "hi" } })).status()).toBe(401);
    expect((await request.get("/api/v2/rooms/general/messages")).status()).toBe(404);
    const rooms = await (await request.get("/api/v2/rooms")).json();
    expect(rooms.map((r) => r.id)).toEqual(["appeal-hub", "hen-ho"]);
});

test("production headers: CSP and popup-safe COOP on the served SPA", async ({ request }) => {
    const res = await request.get("/");
    expect(res.status()).toBe(200);
    const csp = res.headers()["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(res.headers()["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
    expect(res.headers()["x-powered-by"]).toBeUndefined();
});

test("exactly 1 WebSocket across 20+ messages; scoped rooms; switching rooms swaps the socket", async ({ page, request }) => {
    const sockets = [];
    let frames = 0;
    page.on("websocket", (ws) => {
        if (!ws.url().includes(":6003")) return;
        const entry = { url: ws.url(), closed: false };
        sockets.push(entry);
        ws.on("close", () => { entry.closed = true; });
        ws.on("framereceived", (f) => { if (String(f.payload).includes('"event":"new-message"')) frames += 1; });
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/");
    await signInWithPopup(page, "Huong Giang");
    const composer = page.getByLabel("Message Community Appeal Hub");
    await expect(composer).toBeEnabled();
    await expect.poll(() => sockets.length).toBe(1);
    const before = await (await request.get(STATS)).json();

    // 3 from the page, 18 from three other participants (each under the 10/min limit).
    const expected = [];
    for (let i = 1; i <= 3; i++) {
        const text = `UI evidence note ${i} [${RUN}]`;
        expected.push(text);
        await composer.fill(text);
        await page.getByRole("button", { name: "Send" }).click();
        await expect(page.locator(".bubble__text").getByText(text, { exact: true })).toBeVisible();
    }
    const others = await Promise.all(["Khiem", "Soopi Watch", "Mod Team"].map((n) => emulatorUser(request, n)));
    for (let i = 1; i <= 6; i++) {
        for (const [k, token] of others.entries()) {
            const text = `Peer ${k} check ${i} [${RUN}]`;
            expected.push(text);
            await post(request, token, "appeal-hub", text);
        }
    }
    const leak = `Tactical only [${RUN}]`;
    await post(request, others[0], "hen-ho", leak);

    const list = page.getByRole("list", { name: "Messages in Community Appeal Hub" });
    for (const text of expected) await expect(list.getByText(text, { exact: true })).toHaveCount(1);
    await expect(list.getByText(leak)).toHaveCount(0);
    // DOM order = server order
    const rendered = (await list.locator(".bubble__text").allTextContents()).filter((t) => t.endsWith(`[${RUN}]`));
    expect(rendered).toEqual(expected);

    const after = await (await request.get(STATS)).json();
    expect(expected.length).toBeGreaterThanOrEqual(20);
    expect(frames).toBeGreaterThanOrEqual(expected.length);
    expect(sockets.filter((s) => !s.closed)).toHaveLength(1);
    expect(sockets).toHaveLength(1);
    expect(after.activeConnections).toBe(1);
    expect(after.connectionsOpened).toBe(before.connectionsOpened);

    expect(await smallTargets(page)).toEqual([]);
    const axe = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(axe.violations.map((v) => `${v.id} ×${v.nodes.length}`)).toEqual([]);

    // Room switch: old socket closed, one new socket, tactical history shown.
    await page.getByRole("button", { name: /Hẹn Hò Nhưng Không Yêu/ }).click();
    await expect(page.getByRole("list", { name: "Messages in Hẹn Hò Nhưng Không Yêu" }).getByText(leak)).toBeVisible();
    await expect.poll(() => sockets.filter((s) => !s.closed).length).toBe(1);
    expect(sockets).toHaveLength(2);
    expect(sockets[0].closed).toBe(true);
    await expect.poll(async () => (await (await request.get(STATS)).json()).activeConnections).toBe(1);
    expect(errors).toEqual([]);
});

test("adaptive drawer: toggle + aria-expanded below 600px, permanent sidebar above", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const toggle = page.getByRole("button", { name: /Rooms/ });
    const drawer = page.getByRole("navigation", { name: "Rooms" });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(drawer).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(drawer).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    const axeNarrow = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(axeNarrow.violations.map((v) => `${v.id} ×${v.nodes.length}`)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();

    // 600px is measured on the workspace container (main's content box):
    // 640px viewport - 24px padding = 616px >= 600 -> sidebar.
    await page.setViewportSize({ width: 640, height: 812 });
    await expect(toggle).toBeHidden();
    await expect(drawer).toBeVisible();
    // 610px viewport -> 586px container < 600 -> drawer again (container, not viewport).
    await page.setViewportSize({ width: 610, height: 812 });
    await expect(toggle).toBeVisible();
    await expect(drawer).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(drawer).toBeVisible();
    const axeWide = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(axeWide.violations.map((v) => `${v.id} ×${v.nodes.length}`)).toEqual([]);
});
