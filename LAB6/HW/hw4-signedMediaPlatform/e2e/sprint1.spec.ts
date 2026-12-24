import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { EMULATOR, createAccount, signIn, uniqueEmail, watchConsole } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("Sprint 1: stories, upload, and Like/Verify deltas across two users with zero console warnings", async ({ browser, request }) => {
    const [alice, bao] = await Promise.all([createAccount(request, "Alice Evidence"), createAccount(request, "Bao Verifier")]);
    // Separate contexts = separate users/sessions (and AxeBuilder needs a context page).
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    const problems = [a, b].map(watchConsole);

    await a.goto("/");
    await signIn(a, alice);
    await b.goto("/");
    await signIn(b, bao);

    // Incident Stories carousel: a bubble picks the sourced slide.
    const ruling = a.getByRole("button", { name: /Permanent ban/ });
    await ruling.click();
    await expect(ruling).toHaveAttribute("aria-current", "true");
    await expect(a.getByRole("article", { name: /: Permanent ban$/ }).getByRole("link", { name: /Sports Kyunghyang/ })).toBeVisible();

    // EvidenceUploadForm → PostStream on both pages.
    const caption = `KRAFTON: eligibility for PGC, PGS and PNC permanently suspended ${Date.now()}`;
    await a.getByLabel("Caption").fill(caption);
    await a.getByLabel("Source link (optional)").fill("https://sports.khan.co.kr/en/article/202609241017007");
    await a.getByRole("button", { name: "Post evidence" }).click();
    const cardA = a.getByRole("article", { name: "Alice Evidence" }).filter({ hasText: caption });
    const cardB = b.getByRole("article", { name: "Alice Evidence" }).filter({ hasText: caption });
    await expect(cardA).toHaveCount(1);
    await expect(cardB).toHaveCount(1);
    await expect(cardA.getByRole("button", { name: /^Verify/ })).toHaveCount(0); // own post

    // Bao likes and verifies; Alice's page updates from the Pusher delta.
    const likeB = cardB.getByRole("button", { name: /^Like Alice Evidence's evidence/ });
    await expect(likeB).toHaveAttribute("aria-pressed", "false");
    await likeB.click();
    await expect(cardB.getByRole("button", { name: "Like Alice Evidence's evidence, 1 like" })).toHaveAttribute("aria-pressed", "true");
    // HW4 EvidencePostCard: constant label, state in aria-pressed, count in the description.
    const verifyB = cardB.getByRole("button", { name: "Verify Evidence" });
    await verifyB.click();
    await expect(verifyB).toHaveAttribute("aria-pressed", "true");
    await expect(verifyB).toHaveAccessibleDescription("Alice Evidence 1 verification");
    await expect(cardB.getByText("Evidence Verified")).toBeVisible();

    const likeA = cardA.getByRole("button", { name: "Like Alice Evidence's evidence, 1 like" });
    await expect(likeA).toBeVisible();
    await expect(likeA).toHaveAttribute("aria-pressed", "false"); // pressed state is per viewer
    await expect(cardA.getByText("Your evidence · 1 verification")).toBeVisible();

    // Un-like reaches the other page too.
    await cardB.getByRole("button", { name: /^Like/ }).click();
    await expect(cardA.getByRole("button", { name: "Like Alice Evidence's evidence, 0 likes" })).toBeVisible();

    // Share: keyboard-operable, reports "Link shared." as status text. Edge on Windows implements
    // navigator.share (an OS sheet Playwright cannot drive), so it is stubbed
    // to record the payload and resolve as if the user picked a target.
    await b.evaluate(() => {
        const calls: ShareData[] = [];
        Object.assign(window, { __shares: calls });
        navigator.share = async (data?: ShareData) => {
            calls.push(data ?? {});
        };
    });
    const share = cardB.getByRole("button", { name: "Share Alice Evidence's evidence" });
    await share.focus();
    await b.keyboard.press("Enter");
    await expect(cardB.getByRole("status").filter({ hasText: "Link shared." })).toBeVisible();
    await expect(share).not.toHaveAttribute("aria-pressed");
    const shared = await b.evaluate(() => (window as unknown as { __shares: ShareData[] }).__shares);
    expect(shared).toHaveLength(1);
    expect(shared[0]?.url).toMatch(/\/#post-[a-f0-9]{24}$/);

    const axe = await new AxeBuilder({ page: a }).withTags(WCAG).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    expect(problems.flat()).toEqual([]);
    await ctxA.close();
    await ctxB.close();
});

test("Share falls back to the clipboard where Web Share is unavailable", async ({ browser, request }) => {
    const account = await createAccount(request, "Clip Sharer");
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
    });
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, account);
    const caption = `Clipboard share ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    const card = page.getByRole("article", { name: "Clip Sharer" }).filter({ hasText: caption });
    await card.getByRole("button", { name: "Share Clip Sharer's evidence" }).click();
    await expect(card.getByRole("status").filter({ hasText: "Link shared." })).toBeVisible();
    const id = await card.getAttribute("id");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`http://localhost:5281/#${id}`);
    await context.close();
});

test("a signed-out Like opens the sign-in dialog instead of calling the API", async ({ page, request }) => {
    const signUp = await request.post(`${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
        data: { email: uniqueEmail("seed"), password: "justice2026", returnSecureToken: true }
    });
    const { idToken } = (await signUp.json()) as { idToken: string };
    const caption = `Seeded for signed-out test ${Date.now()}`;
    const seeded = await request.post("/api/v2/posts", { headers: { Authorization: `Bearer ${idToken}` }, data: { caption } });
    expect(seeded.status()).toBe(201);

    const reactionCalls: string[] = [];
    page.on("request", (req) => {
        if (/\/api\/v2\/posts\/[a-f0-9]{24}\//.test(req.url())) reactionCalls.push(req.url());
    });
    await page.goto("/");
    const card = page.getByRole("article").filter({ hasText: caption });
    await card.getByRole("button", { name: /^Like / }).click();
    await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
    expect(reactionCalls).toEqual([]);
});

test("feed layout fits a 375px phone without horizontal page scroll", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("list", { name: "Case stories" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
});
