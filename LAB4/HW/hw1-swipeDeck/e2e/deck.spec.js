import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const currentCard = (page) => page.getByRole("region", { name: "Current card" }).locator("article");
const metric = (page, name) => page.locator(`[data-metric="${name}"]`);

async function dragCard(page, deltaX) {
    const box = await currentCard(page).boundingBox();
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + deltaX / 2, y, { steps: 5 });
    await page.mouse.move(x + deltaX, y, { steps: 5 });
    await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(currentCard(page)).toBeVisible();
});

test("a mouse drag past the threshold swipes; a short drag snaps back", async ({ page }) => {
    const first = await currentCard(page).getAttribute("data-card-id");
    await dragCard(page, 40);
    await expect(currentCard(page)).toHaveAttribute("data-card-id", first);
    await expect(metric(page, "swiped")).toHaveText("0");

    await dragCard(page, -150);
    await expect(metric(page, "released")).toHaveText("1");
    await expect(currentCard(page)).not.toHaveAttribute("data-card-id", first);
});

test("keyboard: arrows swipe, U undoes in LIFO order", async ({ page }) => {
    const first = await currentCard(page).getAttribute("data-card-id");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(metric(page, "swiped")).toHaveText("2");
    await page.keyboard.press("u");
    await page.keyboard.press("Control+z");
    await expect(metric(page, "swiped")).toHaveText("0");
    await expect(currentCard(page)).toHaveAttribute("data-card-id", first);
    await expect(metric(page, "score")).toHaveText("0");
});

test("touch-action lets the page scroll vertically over the card", async ({ page }) => {
    await expect(currentCard(page)).toHaveCSS("touch-action", "pan-y");
});

test("no horizontal overflow at 375px and no axe violations", async ({ page }) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations).toEqual([]);
});
