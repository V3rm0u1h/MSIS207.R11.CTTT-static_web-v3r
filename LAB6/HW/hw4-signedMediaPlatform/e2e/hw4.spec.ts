import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { EMULATOR, PNG_1PX, STORE, createAccount, signIn, watchConsole } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("HW4 sign-cloudinary: 401 without a verified token; a verified caller gets evidence-feed with a 1-hour TTL", async ({ request }) => {
    const attempts: Record<string, string>[] = [{}, { Authorization: "Bearer not-a-firebase-token" }];
    for (const headers of attempts) {
        const res = await request.post("/api/v2/media/sign-cloudinary", { headers, data: { contentType: "image/png", size: 100 } });
        expect(res.status()).toBe(401);
        expect(await res.json()).not.toHaveProperty("signature");
    }
    const signUp = await request.post(`${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
        data: { email: `hw4-${Date.now()}@example.com`, password: "justice2026", returnSecureToken: true }
    });
    const { idToken, localId } = (await signUp.json()) as { idToken: string; localId: string };
    const res = await request.post("/api/v2/media/sign-cloudinary", { headers: { Authorization: `Bearer ${idToken}` }, data: { contentType: "image/png", size: 100 } });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ folder: "evidence-feed", ttl: 3600, cloudName: "demo-hw4", apiKey: "local-api-key" });
    expect(String(body["publicId"]).startsWith(`${localId}/`)).toBe(true);
    expect(Number(body["timestamp"])).toBeGreaterThan(Date.now() / 1000 - 60);
    expect(JSON.stringify(body)).not.toContain("local-api-secret");
});

test("EvidencePostCard: keyboard verify toggle with a constant label, persisted and live, passes axe with zero console output", async ({ browser, request }) => {
    const [alice, bao] = await Promise.all([createAccount(request, "Alice Himass"), createAccount(request, "Bao Witness")]);
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    const problems = [a, b].map(watchConsole);
    // Output from app code: a console call carries the calling script's URL and line. Browser
    // interventions (Edge logs one for loading="lazy") are attributed to the document at line 0.
    const appLogs: string[] = [];
    for (const page of [a, b]) {
        page.on("console", (msg) => {
            const { url, lineNumber } = msg.location();
            if (lineNumber > 0 && /\.(m?[jt]sx?)(\?|$)/.test(url) && !url.includes("/@vite/")) appLogs.push(`${msg.type()}: ${msg.text()} (${url}:${lineNumber})`);
        });
    }
    await a.goto("/");
    await signIn(a, alice);
    await b.goto("/");
    await signIn(b, bao);

    // Alice posts evidence with an image through the signed direct upload.
    const caption = `#JusticeForHimassTanVuu ruling screenshot ${Date.now()}`;
    await a.getByLabel("Caption").fill(caption);
    await a.getByLabel(/^Choose image/).setInputFiles({ name: "ruling.png", mimeType: "image/png", buffer: PNG_1PX });
    await expect(a.getByRole("status").filter({ hasText: "Image uploaded." })).toBeVisible();
    await a.getByRole("button", { name: "Post evidence" }).click();

    // Bao's card arrives over Pusher with the contract structure.
    const card = b.getByRole("article", { name: "Alice Himass" }).filter({ hasText: caption });
    await expect(card).toHaveCount(1);
    await expect(card.getByRole("heading", { level: 3, name: "Alice Himass" })).toBeVisible();
    await expect(card.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
    const img = card.getByRole("img");
    await expect(img).toHaveAttribute("loading", "lazy");
    await expect(img).toHaveAccessibleName("Evidence photo posted by Alice Himass");
    await expect(img).toHaveAttribute("src", new RegExp(`^${STORE}/demo-hw4/image/upload/v\\d+/evidence-feed/[\\w-]+/[0-9a-f-]{36}\\.png$`));
    await expect(card.getByText(caption, { exact: true })).toBeVisible();

    // Keyboard: Tab to the toggle and press Space. The name never changes; aria-pressed does.
    const toggle = card.getByRole("button", { name: "Verify Evidence" });
    await toggle.focus();
    await expect(toggle).toBeFocused();
    await b.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveAccessibleName("Verify Evidence");
    await expect(toggle).toHaveAccessibleDescription("Alice Himass 1 verification");
    await expect(card.getByText("Evidence Verified")).toBeVisible();

    // The author sees the count live; the verification survives a reload (server state, not useState).
    await expect(a.getByRole("article", { name: "Alice Himass" }).filter({ hasText: caption }).getByText("Your evidence · 1 verification")).toBeVisible();
    await b.reload();
    const again = b.getByRole("article", { name: "Alice Himass" }).filter({ hasText: caption }).getByRole("button", { name: "Verify Evidence" });
    await expect(again).toHaveAttribute("aria-pressed", "true");

    // Un-verify with Enter.
    await again.focus();
    await b.keyboard.press("Enter");
    await expect(again).toHaveAttribute("aria-pressed", "false");
    await expect(b.getByText("Evidence Verified")).toHaveCount(0);
    await again.focus();
    await b.keyboard.press("Enter");
    await expect(again).toHaveAttribute("aria-pressed", "true");

    // WCAG 2.2 AA on the verifier's page, with the badge and pressed toggle showing.
    const axe = await new AxeBuilder({ page: b }).withTags(WCAG).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    // Zero console artifacts: no warnings/errors, and no debugging output at all.
    expect(problems.flat()).toEqual([]);
    expect(appLogs.filter((l) => !/Download the React DevTools/.test(l))).toEqual([]);
    await ctxA.close();
    await ctxB.close();
});
