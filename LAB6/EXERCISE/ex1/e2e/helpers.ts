import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const EMULATOR = "http://127.0.0.1:9211";
export const PUSHER_STATS = "http://127.0.0.1:6211/stats";
export const STORE = "http://127.0.0.1:7211";

export function uniqueEmail(tag: string) {
    return `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

/** Creates an emulator account over REST (fast) with a display name. */
export async function createAccount(request: APIRequestContext, displayName: string) {
    const email = uniqueEmail(displayName.toLowerCase().replace(/\W+/g, ""));
    const password = "justice2026";
    const res = await request.post(`${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
        data: { email, password, displayName, returnSecureToken: true }
    });
    expect(res.ok()).toBe(true);
    return { email, password, displayName };
}

export async function signIn(page: Page, account: { email: string; password: string; displayName: string }) {
    await page.getByRole("button", { name: "Sign in" }).click();
    const dialog = page.getByRole("dialog", { name: "Sign in" });
    await dialog.getByLabel("Email").fill(account.email);
    await dialog.getByLabel("Password").fill(account.password);
    await dialog.getByLabel("Password").press("Enter");
    await expect(page.getByText("Signed in as")).toContainText(account.displayName);
}

/** Collects console warnings/errors and page errors for zero-warning assertions. */
export function watchConsole(page: Page): string[] {
    const problems: string[] = [];
    page.on("console", (msg) => {
        if (msg.type() === "warning" || msg.type() === "error") problems.push(`${msg.type()}: ${msg.text()}`);
    });
    page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
    return problems;
}

export async function pusherStats(request: APIRequestContext): Promise<{ activeConnections: number; channels: Record<string, number> }> {
    return (await request.get(PUSHER_STATS)).json();
}

// 1×1 PNG.
export const PNG_1PX = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
        "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
    "hex"
);
