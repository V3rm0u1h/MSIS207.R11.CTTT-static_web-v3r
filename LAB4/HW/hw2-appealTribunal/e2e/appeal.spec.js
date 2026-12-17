import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("keyboard-only appeal: errors on submit, focus moves, valid submit shows the inspector", async ({ page }) => {
    await page.goto("/dossier/himass");
    const submit = page.getByRole("button", { name: "Submit appeal" });
    await submit.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel(/Your name or handle/)).toBeFocused();
    await expect(page.getByRole("alert")).toHaveCount(4);

    await page.keyboard.type("Himass");
    await page.keyboard.press("Tab");
    await page.keyboard.type("himass@example.com");
    await page.keyboard.press("Tab");
    await page.keyboard.type("PVS-R3-M07");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab"); // evidence link is optional
    await page.keyboard.type("The flagged recoil came from a firmware bug; replay attached.");
    await expect(page.getByRole("alert")).toHaveCount(0); // errors cleared live
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");

    const inspector = page.getByRole("region", { name: "Submitted appeal" });
    await expect(inspector.getByRole("definition").first()).toHaveText("Himass");
});

test("the SLA countdown ticks in real time", async ({ page }) => {
    await page.goto("/dossier/tanvuu");
    const clock = page.getByTestId("sla-remaining");
    const first = await clock.textContent();
    await expect(clock).not.toHaveText(first, { timeout: 2500 });
});

test("a closed case offers no form", async ({ page }) => {
    await page.goto("/dossier/lanhcanh");
    await expect(page.getByText(/window for case FP-2026-037 is closed/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit appeal" })).toHaveCount(0);
});

test("no axe violations with every error showing", async ({ page }) => {
    await page.goto("/dossier/himass");
    await page.getByRole("button", { name: "Submit appeal" }).click();
    await expect(page.getByRole("alert")).toHaveCount(4);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations).toEqual([]);
});
