import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const dialog = (page) => page.locator("dialog.photo-dialog");
const focusedPhotoLink = (page) => page.evaluate(() => document.activeElement?.getAttribute("data-photo-link"));

test("keyboard only: Enter opens, focus lands on Close, Esc returns focus to the tile", async ({ page }) => {
    await page.goto("/gallery/backstage");
    await page.locator('[data-photo-link="coach-talk"]').focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Coach talk" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Close/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).not.toBeVisible();
    expect(await focusedPhotoLink(page)).toBe("coach-talk");
});

test("Tab never reaches the page behind the modal", async ({ page }) => {
    await page.goto("/gallery/backstage?photoId=warmup-room");
    await expect(dialog(page)).toBeVisible();
    for (let i = 0; i < 8; i += 1) {
        await page.keyboard.press("Tab");
        const insideOrChrome = await page.evaluate(() => {
            const el = document.activeElement;
            // body = focus moved to the browser UI between cycles, which is allowed
            return el === document.body || el.closest("dialog") !== null;
        });
        expect(insideOrChrome).toBe(true);
    }
});

test("→ then Back-button close: focus goes to the shown photo's tile", async ({ page }) => {
    await page.goto("/gallery/backstage");
    await page.locator('[data-photo-link="warmup-room"]').click();
    await expect(page.getByRole("dialog", { name: "Warm-up room" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("dialog", { name: "Coach talk" })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Photo 2 of 3 in Backstage");
    await page.goBack();
    await expect(dialog(page)).not.toBeVisible();
    await expect(page).toHaveURL(/\/gallery\/backstage$/);
    expect(await focusedPhotoLink(page)).toBe("coach-talk");
});

test("a deep link: closing focuses the tile, not <body>", async ({ page }) => {
    await page.goto("/gallery/fan-zone?photoId=chicken-dinner");
    await page.getByRole("button", { name: /Close/ }).click();
    expect(await focusedPhotoLink(page)).toBe("chicken-dinner");
});

test("no axe violations with the dialog open", async ({ page }) => {
    await page.goto("/gallery/grand-finals?photoId=final-circle");
    await expect(dialog(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations).toEqual([]);
});

test("the dialog fits a 375px screen and its targets are at least 24×24", async ({ page }) => {
    await page.goto("/gallery/grand-finals?photoId=trophy-lift");
    const box = await dialog(page).boundingBox();
    expect(box.width).toBeLessThanOrEqual(375);
    for (const button of await dialog(page).getByRole("button").all()) {
        const b = await button.boundingBox();
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(24);
    }
});
