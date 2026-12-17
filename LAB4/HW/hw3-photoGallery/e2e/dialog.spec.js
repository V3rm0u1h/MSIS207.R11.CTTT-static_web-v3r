import { expect, test } from "@playwright/test";

const dialog = (page) => page.locator("dialog.photo-dialog");

test("thumbnail → modal dialog; Escape closes it and restores the URL", async ({ page }) => {
    await page.goto("/gallery/grand-finals");
    await page.getByRole("link", { name: /championship trophy/ }).click();
    await expect(page).toHaveURL(/\?photoId=trophy-lift$/);
    await expect(page.getByRole("dialog", { name: "Trophy lift" })).toBeVisible();
    // Native modal: the rest of the page is inert.
    expect(await dialog(page).evaluate((d) => d.matches(":modal"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).not.toBeVisible();
    await expect(page).toHaveURL(/\/gallery\/grand-finals$/);
});

test("the browser Back button closes the dialog; Forward reopens it", async ({ page }) => {
    await page.goto("/gallery");
    await page.getByRole("link", { name: /Two casters/ }).click();
    await expect(page.getByRole("dialog", { name: "Caster desk" })).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).not.toBeVisible();
    await page.goForward();
    await expect(page.getByRole("dialog", { name: "Caster desk" })).toBeVisible();
});

test("a deep link opens the photo; Close keeps other parameters", async ({ page }) => {
    await page.goto("/gallery/fan-zone?view=compact&photoId=chicken-dinner");
    await expect(page.getByRole("dialog", { name: "Chicken dinner" })).toBeVisible();
    await page.getByRole("button", { name: /Close/ }).click();
    await expect(dialog(page)).not.toBeVisible();
    await expect(page).toHaveURL(/\/gallery\/fan-zone\?view=compact$/);
});

test("the page behind the open modal does not scroll", async ({ page }) => {
    await page.goto("/gallery?photoId=final-circle");
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
});
