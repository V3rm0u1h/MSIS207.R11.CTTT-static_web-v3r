import { crc32, deflateSync } from "node:zlib";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const EMULATOR = "http://127.0.0.1:9281";
export const PUSHER_STATS = "http://127.0.0.1:6281/stats";
export const STORE = "http://127.0.0.1:7281";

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

/** A real, decodable PNG of random RGB pixels (stored, not compressed: ~3 B/px). */
export function makePng(width: number, height: number): Buffer {

    const chunk = (type: string, data: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
    const raw = Buffer.alloc((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) {
        const row = y * (width * 3 + 1);
        raw[row] = 0; // filter: none
        for (let i = 1; i <= width * 3; i++) raw[row + i] = (i * 31 + y * 17) ^ ((i * y) & 0xff);
    }
    return Buffer.concat([
        Buffer.from("89504e470d0a1a0a", "hex"),
        chunk("IHDR", ihdr),
        chunk("IDAT", deflateSync(raw, { level: 0 })),
        chunk("IEND", Buffer.alloc(0))
    ]);
}
