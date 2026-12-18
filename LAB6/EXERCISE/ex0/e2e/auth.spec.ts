import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const EMULATOR = "http://127.0.0.1:9201";

/** Collects console warnings/errors and page errors for a zero-warning assertion. */
function watchConsole(page: Page): string[] {
    const problems: string[] = [];
    page.on("console", (msg) => {
        if (msg.type() === "warning" || msg.type() === "error") problems.push(`${msg.type()}: ${msg.text()}`);
    });
    page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
    return problems;
}

function uniqueEmail(tag: string) {
    return `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

test.beforeAll(async ({ request }) => {
    await request.delete(`${EMULATOR}/emulator/v1/projects/demo-lab6/accounts`);
});

test("register in the native dialog, sign out, sign back in — no console warnings", async ({ page }) => {
    const problems = watchConsole(page);
    const email = uniqueEmail("reg");
    await page.goto("/");

    await page.getByRole("button", { name: "Create account" }).click();
    const dialog = page.getByRole("dialog", { name: "Create an account" });
    await expect(dialog).toBeVisible();
    await expect(page.getByLabel("Display name")).toBeFocused();

    await dialog.getByLabel("Display name").fill("Justice Watcher");
    await dialog.getByLabel("Email").fill(email);
    await dialog.getByLabel("Password", { exact: true }).fill("justice2026");
    await dialog.getByLabel("Confirm password").fill("justice2026");
    await dialog.getByLabel("Confirm password").press("Enter");

    await expect(dialog).toBeHidden();
    await expect(page.getByText("Signed in as")).toContainText("Justice Watcher");

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign in" }).click();
    const signIn = page.getByRole("dialog", { name: "Sign in" });
    await signIn.getByLabel("Email").fill(email.toUpperCase());
    await signIn.getByLabel("Password").fill("justice2026");
    await signIn.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Signed in as")).toContainText("Justice Watcher");

    await page.reload();
    await expect(page.getByText("Signed in as")).toContainText("Justice Watcher");
    expect(problems).toEqual([]);
});

test("wrong password is announced in the dialog; Escape closes and restores focus", async ({ page, request }) => {
    const email = uniqueEmail("bad");
    const res = await request.post(`${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
        data: { email, password: "rightpass1", returnSecureToken: true }
    });
    expect(res.ok()).toBe(true);

    await page.goto("/");
    const opener = page.getByRole("button", { name: "Sign in" });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Sign in" });
    await dialog.getByLabel("Email").fill(email);
    await dialog.getByLabel("Password").fill("wrongpass1");
    await dialog.getByLabel("Password").press("Enter");
    await expect(dialog.getByRole("alert")).toHaveText("Email or password is incorrect.");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
});

test("invalid registration shows linked field errors and passes axe (WCAG 2.2 AA)", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create account" }).click();
    const dialog = page.getByRole("dialog", { name: "Create an account" });
    await dialog.getByRole("button", { name: "Create an account" }).click();
    await expect(dialog.getByLabel("Display name")).toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByLabel("Display name")).toHaveAccessibleDescription("Use at least 2 characters");

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("the shipped bundle contains no hardcoded Google API key", async ({ page }) => {
    await page.goto("/");
    const scripts = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("/src/")));
    for (const url of scripts) {
        const body = await (await page.request.get(url)).text();
        expect(body, url).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
    }
});
