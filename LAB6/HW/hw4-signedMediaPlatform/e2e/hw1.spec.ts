import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createAccount, signIn, watchConsole } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Holds matching requests until release() is called. */
function gate(page: Page, method: string, url: RegExp) {
    let release!: () => void;
    const open = new Promise<void>((r) => (release = r));
    const handler = async (route: Route) => {
        if (route.request().method() !== method) return route.fallback();
        await open;
        await route.continue();
    };
    return { install: () => page.route(url, handler), release };
}

test("optimistic post: a busy pending card shows at once and is replaced in place by the server post", async ({ page, request }) => {
    const problems = watchConsole(page);
    const account = await createAccount(request, "Optimistic Poster");
    await page.goto("/");
    await signIn(page, account);
    const held = gate(page, "POST", /\/api\/v2\/posts$/);
    await held.install();

    const caption = `Optimistic evidence ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    const cards = page.getByRole("article", { name: "Optimistic Poster" }).filter({ hasText: caption });
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute("aria-busy", "true");
    await expect(cards.getByText("Posting…")).toBeVisible();
    await expect(cards.getByRole("button")).toHaveCount(0);
    // The pending card is the first item: DOM order = newest first.
    await expect(page.getByRole("list", { name: "Evidence posts" }).getByRole("article").first()).toContainText(caption);

    held.release();
    await expect(cards).not.toHaveAttribute("aria-busy", "true");
    await expect(cards.getByRole("button", { name: /^Like/ })).toBeVisible();
    await expect(cards).toHaveCount(1); // HTTP response + Pusher echo did not duplicate it
    await expect(page.getByRole("status").filter({ hasText: "Evidence posted." })).toBeVisible();
    expect(problems).toEqual([]);
});

test("a rejected post removes its pending card again (rollback) and announces the error", async ({ page, request }) => {
    const account = await createAccount(request, "Rejected Poster");
    await page.goto("/");
    await signIn(page, account);
    let release!: () => void;
    const open = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/v2\/posts$/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await open;
        await route.fulfill({ status: 503, json: { error: "Service unavailable" } });
    });
    const caption = `Rejected ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    const card = page.getByRole("article").filter({ hasText: caption });
    await expect(card).toHaveAttribute("aria-busy", "true");
    release();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: "Service unavailable" })).toBeVisible();
    await expect(page.getByLabel("Caption")).toHaveValue(caption);
});

test("lost response: the retry reuses the clientId and the API returns the post it already created (exactly one)", async ({ page, request }) => {
    const problems = watchConsole(page);
    const account = await createAccount(request, "Rollback Poster");
    await page.goto("/");
    await signIn(page, account);
    const sent: string[] = [];
    // First attempt: the request reaches the API (post created) but the response is lost.
    await page.route(/\/api\/v2\/posts$/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        sent.push(String(JSON.parse(route.request().postData() ?? "{}").clientId));
        await route.fetch();
        await route.abort("connectionreset");
    }, { times: 1 });

    const caption = `Lost response ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Posting failed" })).toBeVisible();
    await expect(page.getByLabel("Caption")).toHaveValue(caption);

    page.on("request", (req) => {
        if (req.method() === "POST" && /\/api\/v2\/posts$/.test(req.url())) sent.push(String(JSON.parse(req.postData() ?? "{}").clientId));
    });
    await page.getByRole("button", { name: "Post evidence" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Evidence posted." })).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(sent[0]);
    await expect(page.getByRole("article").filter({ hasText: caption })).toHaveCount(1);
    const all = (await (await request.get("/api/v2/posts?limit=50")).json()) as { posts: { caption: string }[] };
    expect(all.posts.filter((p) => p.caption === caption)).toHaveLength(1);
    // The aborted fetch logs a network error by design; nothing else may be logged.
    expect(problems.filter((p) => !p.includes("Failed to load resource"))).toEqual([]);
});

test("optimistic Like flips aria-pressed immediately and rolls back when the API fails", async ({ browser, request }) => {
    const [author, liker] = await Promise.all([createAccount(request, "Like Author"), createAccount(request, "Like Tester")]);
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto("/");
    await signIn(page, author);
    const caption = `Like rollback ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Evidence posted." })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await signIn(page, liker);

    let release!: () => void;
    const open = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/v2\/posts\/[a-f0-9]{24}\/likes$/, async (route) => {
        await open;
        await route.fulfill({ status: 500, json: { error: "Boom" } });
    });
    const card = page.getByRole("article", { name: "Like Author" }).filter({ hasText: caption });
    await card.getByRole("button", { name: /^Like/ }).click();
    const pressed = card.getByRole("button", { name: "Like Like Author's evidence, 1 like" });
    await expect(pressed).toHaveAttribute("aria-pressed", "true");
    await expect(pressed).toHaveAttribute("aria-busy", "true");
    release();
    await expect(card.getByRole("button", { name: "Like Like Author's evidence, 0 likes" })).toHaveAttribute("aria-pressed", "false");
    await expect(card.getByRole("alert")).toHaveText("Could not update your like; it was undone.");
    await ctx.close();
});

test("incident Stories carousel works from the keyboard and passes axe (WCAG 2.2 AA)", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/");
    const carousel = page.getByRole("region", { name: /^Incident stories/ });
    await expect(carousel).toHaveAttribute("aria-roledescription", "carousel");
    const slides = carousel.locator('[aria-roledescription="slide"]');
    const total = await slides.count();
    expect(total).toBeGreaterThan(3);
    await expect(carousel.getByRole("article", { name: /^1 of \d+: / })).toBeVisible();

    const next = carousel.getByRole("button", { name: "Next story" });
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(carousel.getByRole("article", { name: new RegExp(`^2 of ${total}: `) })).toBeVisible();
    await expect(next).toBeFocused();
    await expect(carousel.getByRole("article", { name: /^1 of / })).toBeHidden();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Space");
    await page.keyboard.press("Space");
    await expect(carousel.getByRole("article", { name: new RegExp(`^${total} of ${total}: `) })).toBeVisible();

    // No auto-rotation: the slide stays put.
    await page.waitForTimeout(1500);
    await expect(carousel.getByRole("article", { name: new RegExp(`^${total} of ${total}: `) })).toBeVisible();

    const axe = await new AxeBuilder({ page }).include(".stories").withTags(WCAG).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(problems).toEqual([]);
});
