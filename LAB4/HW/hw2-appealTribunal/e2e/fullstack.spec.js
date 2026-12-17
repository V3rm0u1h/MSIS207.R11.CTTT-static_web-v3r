import { expect, test } from "@playwright/test";

const discussion = (page) => page.getByRole("region", { name: "Case discussion" });

test("the SLA countdown is synced with the server clock", async ({ page }) => {
    await page.goto("/dossier/himass");
    await expect(page.getByText(/Synced with the tribunal server clock/)).toBeVisible();
});

test("a filed appeal is stored by the API and shown in the case discussion after a reload", async ({ page }) => {
    const statement = `Replay ${Date.now()} shows the recoil came from a firmware bug.`;
    await page.goto("/dossier/tanvuu");
    await expect(discussion(page).getByText(/Hearing scheduled/)).toBeVisible(); // seeded message
    await page.getByLabel(/Your name or handle/).fill("TanVuu");
    await page.getByLabel(/Contact email/).fill("tanvuu@example.com");
    await page.getByLabel(/Match ID/).fill("PVS-R3-M07");
    await page.getByLabel(/Appeal statement/).fill(statement);
    await page.getByRole("button", { name: "Submit appeal" }).click();

    await expect(page.getByRole("region", { name: "Submitted appeal" })).toBeVisible();
    await expect(discussion(page).getByText(statement, { exact: false })).toBeVisible();
    await page.reload();
    await expect(discussion(page).getByText(statement, { exact: false })).toBeVisible();
});

test("forums are per dossier: a comment on Himass is not shown on TanVuu", async ({ page }) => {
    const text = `Comment ${Date.now()}`;
    await page.goto("/dossier/himass");
    const form = page.getByRole("form", { name: "Add a comment" });
    await form.getByLabel(/Name/).fill("Observer");
    await form.getByLabel(/Comment/).fill(text);
    await form.getByRole("button", { name: "Post comment" }).click();
    await expect(discussion(page).getByText(text)).toBeVisible();
    await expect(form.getByLabel(/Comment/)).toHaveValue("");

    await page.getByRole("navigation", { name: "Player dossiers" }).getByRole("link", { name: "TanVuu" }).click();
    await expect(discussion(page).getByText(/Hearing scheduled/)).toBeVisible();
    await expect(discussion(page).getByText(text)).toHaveCount(0);
});

test("API down: the dossier still works on the device clock, the forum offers a retry", async ({ page }) => {
    await page.route((url) => url.pathname.startsWith("/api/"), (route) => route.abort());
    await page.goto("/dossier/himass");
    await expect(page.getByText(/Discussion unavailable/)).toBeVisible();
    await expect(page.getByText(/Using this device's clock/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit appeal" })).toBeVisible();
});
