import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const CONFIRM = "Mutual Response — confirm commitment";
const EXIT = "Dừng Lại — Unbind & Free Memory";

/** Collects console errors/warnings and page errors for the whole test. */
function watchConsole(page) {
    const problems = [];
    page.on("console", (msg) => {
        if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    return problems;
}

const noHorizontalOverflow = (page) =>
    page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const width of [375, 768, 1280]) {
    test(`no horizontal overflow and no axe violations at ${width}px`, async ({ page }) => {
        const problems = watchConsole(page);
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        await expect(page.getByRole("article", { name: "Hen Ho Khong Yeu Analyzer" })).toBeVisible();
        expect(await noHorizontalOverflow(page)).toBe(true);

        const scan = await new AxeBuilder({ page }).analyze();
        expect(scan.violations.map((v) => v.id)).toEqual([]);
        expect(problems).toEqual([]);
    });
}

test("full flow at 375px: red flag, ghosting timeout, reset, mutual response", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/");
    const phase = page.getByLabel("Current status");
    const alert = page.getByRole("region", { name: "Red-flag warning" }).getByRole("status");

    await expect(phase).toHaveText("DATING_NO_LOVE");
    await expect(alert).toHaveText(/^RED-FLAG/);

    // Effort input updates the derived status immediately.
    await page.getByLabel(/^My tries/).fill("600");
    await expect(alert).toHaveText("OK: Stable!");
    await page.getByLabel(/^My tries/).fill("100");
    await expect(alert).toHaveText(/^RED-FLAG/);

    // No response: ghosted after 5 seconds.
    await expect(phase).toHaveText("GHOSTED_EXIT", { timeout: 7000 });
    await expect(alert).toHaveText("OK: Stable!");

    await page.getByRole("button", { name: "Reset analyzer" }).click();
    await page.getByRole("button", { name: "Start dating" }).click();
    await page.getByRole("button", { name: CONFIRM }).click();
    await expect(phase).toHaveText("OFFICIAL_LOVE");
    // The cancelled ghosting timer never fires afterwards.
    await page.waitForTimeout(5500);
    await expect(phase).toHaveText("OFFICIAL_LOVE");

    // Long Vietnamese status message wraps instead of overflowing.
    expect(await noHorizontalOverflow(page)).toBe(true);
    expect(problems).toEqual([]);
});

test("exit aborts a pending mutual response", async ({ page }) => {
    await page.goto("/");
    const phase = page.getByLabel("Current status");
    await page.getByRole("button", { name: CONFIRM }).click();
    await page.getByRole("button", { name: EXIT }).click();
    await expect(phase).toHaveText("GHOSTED_EXIT");
    await page.waitForTimeout(1200);
    await expect(phase).toHaveText("GHOSTED_EXIT");
});

test("keyboard focus is visible on buttons and inputs", async ({ page }) => {
    await page.goto("/");
    for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press("Tab");
        const outline = await page.evaluate(() => {
            const style = getComputedStyle(document.activeElement);
            return { tag: document.activeElement.tagName, style: style.outlineStyle, width: style.outlineWidth };
        });
        expect(["BUTTON", "INPUT"]).toContain(outline.tag);
        expect(outline.style).not.toBe("none");
        expect(outline.width).toBe("3px");
    }
    // Focus order: Confirm, Exit, My tries, Rival tries. Back two = Exit.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: EXIT })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Current status")).toHaveText("GHOSTED_EXIT");
});
