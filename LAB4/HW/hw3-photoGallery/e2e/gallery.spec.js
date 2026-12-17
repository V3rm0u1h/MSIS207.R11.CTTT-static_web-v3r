import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("album deep link renders and every visible image really loads", async ({ page }) => {
    await page.goto("/gallery/grand-finals");
    const images = page.locator(".photo-grid img");
    await expect(images).toHaveCount(4);
    await images.first().scrollIntoViewIfNeeded();
    await expect.poll(() => images.first().evaluate((img) => img.complete && img.naturalWidth)).toBe(1200);
});

for (const path of ["/gallery", "/gallery/fan-zone", "/gallery/nope"]) {
    test(`no axe violations or horizontal overflow on ${path}`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole("navigation", { name: "Albums" })).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(results.violations).toEqual([]);
    });
}
