import { expect, test } from "@playwright/test";

const currentCard = (page) => page.getByRole("region", { name: "Current card" }).locator("article");
const metric = (page, name) => page.locator(`[data-metric="${name}"]`);
const saved = (page) => expect(page.getByText("Đã lưu vào MongoDB.")).toBeVisible();

test("swipes are saved to MongoDB and restored after a reload", async ({ page }) => {
    await page.goto("/");
    await saved(page);
    await page.getByRole("button", { name: /Dừng lại/ }).click();
    await page.getByRole("button", { name: /Cố thêm/ }).click();
    await saved(page);
    const front = await currentCard(page).getAttribute("data-card-id");
    const score = await metric(page, "score").textContent();

    await page.reload();
    await saved(page);
    await expect(currentCard(page)).toHaveAttribute("data-card-id", front);
    await expect(metric(page, "swiped")).toHaveText("2");
    await expect(metric(page, "score")).toHaveText(score);
});

test("an undo is persisted too (LIFO on the server)", async ({ page }) => {
    await page.goto("/");
    await saved(page);
    const first = await currentCard(page).getAttribute("data-card-id");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("u");
    await page.keyboard.press("u");
    await saved(page);

    await page.reload();
    await saved(page);
    await expect(currentCard(page)).toHaveAttribute("data-card-id", first);
    await expect(metric(page, "swiped")).toHaveText("0");
});

test("the server stack matches the client stack exactly", async ({ page, request }) => {
    await page.goto("/");
    await saved(page);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("u");
    await page.keyboard.press("ArrowLeft");
    await saved(page);
    const sessionId = await page.evaluate(() => localStorage.getItem("henho-swipe-deck.sessionId"));
    const res = await request.get(`/api/sessions/${sessionId}/swipes`);
    const { swipes } = await res.json();
    expect(swipes.map((s) => [s.seq, s.direction])).toEqual([[1, "LEFT"], [2, "LEFT"]]);
});

test("Chơi lại từ đầu clears the saved session", async ({ page }) => {
    await page.goto("/");
    await saved(page);
    await page.keyboard.press("ArrowLeft");
    await saved(page);
    await page.getByRole("button", { name: "Chơi lại từ đầu" }).click();
    await saved(page);
    await expect(metric(page, "swiped")).toHaveText("0");
    await page.reload();
    await saved(page);
    await expect(metric(page, "swiped")).toHaveText("0");
});

test("offline: the bundled deck still plays when the API is down", async ({ page }) => {
    // Only the API: a "**/api/**" glob would also block Vite's /src/api/deckApi.js module.
    await page.route((url) => url.pathname.startsWith("/api/"), (route) => route.abort());
    await page.goto("/");
    await expect(page.getByText(/Offline/)).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(metric(page, "swiped")).toHaveText("1");
});
