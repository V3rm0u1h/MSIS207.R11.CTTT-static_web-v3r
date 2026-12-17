import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const nav = (page) => page.getByRole("navigation", { name: "Player dossiers" });

test("a deep link to /dossier/:playerID renders that dossier", async ({ page }) => {
    await page.goto("/dossier/tanvuu");
    await expect(page.getByRole("article", { name: "TanVuu" })).toBeVisible();
    await expect(nav(page).getByRole("link", { name: "TanVuu" })).toHaveAttribute("aria-current", "page");
});

test("sidebar navigation updates the URL and history works", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/dossier$/);
    await nav(page).getByRole("link", { name: "Himass" }).click();
    await expect(page).toHaveURL(/\/dossier\/himass$/);
    await nav(page).getByRole("link", { name: "TanVuu" }).click();
    await page.goBack();
    await expect(page.getByRole("article", { name: "Himass" })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole("article", { name: "TanVuu" })).toBeVisible();
});

test("an unknown player shows the 404 alert inside the layout", async ({ page }) => {
    await page.goto("/dossier/%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E");
    await expect(page.getByRole("alert")).toHaveText("404: Player Dossier Not Found");
    await expect(nav(page)).toBeVisible();
    await expect(page.locator("img")).toHaveCount(0);
});

for (const path of ["/dossier", "/dossier/himass", "/dossier/nobody"]) {
    test(`no axe violations and no horizontal overflow on ${path}`, async ({ page }) => {
        await page.goto(path);
        await expect(nav(page)).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(results.violations).toEqual([]);
    });
}
