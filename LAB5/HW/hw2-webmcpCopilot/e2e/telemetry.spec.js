import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const axe = (page) => new AxeBuilder({ page }).withTags(WCAG).exclude("video").analyze();
const reel = (page, n) => page.getByRole("article").nth(n);

test("reels feed: 100dvh scroll-snap, HUD, GPU marquee, autoplay of the visible reel", async ({ page }) => {
    await page.goto("/");
    const feed = page.getByRole("region", { name: "Reels" });
    await expect(reel(page, 0)).toBeVisible();

    const layout = await feed.evaluate((el) => {
        const cs = getComputedStyle(el);
        const card = getComputedStyle(el.firstElementChild);
        const track = getComputedStyle(el.querySelector(".ticker-track"));
        return { snap: cs.scrollSnapType, height: el.getBoundingClientRect().height, align: card.scrollSnapAlign, anim: track.animationName, vh: innerHeight };
    });
    expect(layout).toMatchObject({ snap: "y mandatory", align: "start", anim: "marquee" });
    expect(layout.height).toBe(layout.vh);

    const hud = reel(page, 0).getByRole("complementary", { name: /Recoil telemetry/ });
    await expect(hud.getByRole("term")).toHaveText(["Frame rate", "Vertical recoil", "Sync offset"]);

    // The first reel autoplays (muted); the toggle reflects it via aria-pressed.
    const toggle = reel(page, 0).getByRole("button", { name: "Toggle reel playback" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
    // Scrolling the next reel into view pauses the first one.
    await feed.press("PageDown");
    await expect(toggle).toHaveAttribute("aria-pressed", "false", { timeout: 10_000 });

    expect((await axe(page)).violations).toEqual([]);
});

test("reduced motion stops the marquee", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const track = page.locator(".ticker-track").first();
    await expect(track).toHaveCSS("animation-name", "none");
    await expect(track).toHaveCSS("transform", "none");
});

test("appeal signature is idempotent per voter: 200 once, then 409, count unchanged", async ({ page, browser }) => {
    await page.goto("/");
    const card = reel(page, 1);
    const sign = card.getByRole("button", { name: /Sign appeal for/ });
    await expect(sign).toHaveAttribute("aria-pressed", "false");

    const first = page.waitForResponse((r) => r.url().includes("/endorse"));
    await sign.click();
    expect((await first).status()).toBe(200);
    const signed = card.getByRole("button", { name: /Appeal signed for/ });
    await expect(signed).toHaveAttribute("aria-pressed", "true");
    await expect(card.locator(".reel-controls__count")).toContainText("1 signature");

    // Same browser (same voter id) after a reload: the server says signed.
    await page.reload();
    await expect(signed).toHaveAttribute("aria-pressed", "true");
    const second = page.waitForResponse((r) => r.url().includes("/endorse"));
    await signed.click();
    expect((await second).status()).toBe(409);
    await expect(card.locator(".reel-controls__count")).toContainText("1 signature");
    await expect(card.getByRole("alert")).toHaveCount(0);

    // A different browser profile is a different voter and is counted.
    const other = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page2 = await other.newPage();
    await page2.goto("/");
    await reel(page2, 1).getByRole("button", { name: /Sign appeal for/ }).click();
    await expect(reel(page2, 1).locator(".reel-controls__count")).toContainText("2 signatures");
    await other.close();
});

test("archive filters: aria-pressed toggles, derived list, API refresh with the filter", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Evidence" }).click();
    await expect(page.getByText(/Showing 1–4 of 6 clips/)).toBeVisible();

    const refresh = page.waitForRequest((r) => r.url().includes("/api/v2/reels?player=TanVuu"));
    const tanvuu = page.getByRole("group", { name: "Player" }).getByRole("button", { name: "TanVuu" });
    await tanvuu.click();
    await refresh;
    await expect(tanvuu).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Showing 1–3 of 3 clips \(6 in total\)/)).toBeVisible();

    await page.getByRole("group", { name: "Tournament stage" }).getByRole("button", { name: "Day 2" }).click();
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["TanVuu POV · Day 2 · slot 6"]);

    // Filters are shared with the feed.
    await page.getByRole("button", { name: "Reels" }).click();
    await expect(page.getByRole("article")).toHaveCount(1);

    await page.getByRole("button", { name: "Evidence" }).click();
    for (const button of await page.getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect((await axe(page)).violations).toEqual([]);
});

test("case file: sourced 23 Sep 2026 ban timeline", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Case file" }).click();
    await expect(page.getByRole("heading", { name: "Case file: PUBG Asia Stars 2026" })).toBeVisible();
    const ruling = page.locator(".case-timeline__entry[data-ban]");
    await expect(ruling.first()).toContainText("Permanent ban");
    await expect(ruling.first().locator("time")).toHaveAttribute("datetime", "2026-09-23");
    const links = page.locator(".case-timeline a");
    expect(await links.count()).toBeGreaterThan(5);
    for (const href of await links.evaluateAll((as) => as.map((a) => a.href))) expect(href).toMatch(/^https:\/\//);
    expect((await axe(page)).violations).toEqual([]);

    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    // Let the 0.2 s colour transition finish, or axe samples a mid-fade colour.
    await expect(page.locator("#root")).toHaveCSS("background-color", "rgb(247, 247, 248)");
    expect((await axe(page)).violations).toEqual([]);
});
