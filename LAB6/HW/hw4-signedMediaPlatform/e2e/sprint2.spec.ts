import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { STORE, createAccount, makePng, signIn, watchConsole } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function throttleUpload(page: Page, bytesPerSecond: number) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: bytesPerSecond });
    return cdp;
}

async function storeStats(page: Page) {
    return (await (await page.request.get(`${STORE}/_stats`)).json()) as { uploads: number; resources: number };
}

test("ImageUpload streams a 3 MB image to Cloudinary with an animated, accessible progress bar, then posts", async ({ page, request }) => {
    const problems = watchConsole(page);
    const account = await createAccount(request, "Progress Poster");
    await page.goto("/");
    await signIn(page, account);

    const png = makePng(1000, 1000); // ~3 MB, decodable
    expect(png.length).toBeGreaterThan(3_000_000);
    expect(png.length).toBeLessThan(5 * 1024 * 1024);
    const cdp = await throttleUpload(page, 1.5 * 1024 * 1024);

    await page.getByLabel(/^Choose image/).setInputFiles({ name: "replay-frame.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("img", { name: "Preview of replay-frame.png" })).toBeVisible();
    const bar = page.getByRole("progressbar", { name: "Uploading image" });
    await expect(bar).toBeVisible();
    await expect(page.getByRole("button", { name: "Waiting for upload…" })).toBeDisabled();

    // Observe a genuinely intermediate value while bytes are in flight.
    await expect.poll(async () => Number(await bar.getAttribute("value")), { timeout: 10_000 }).toBeGreaterThan(5);
    const mid = Number(await bar.getAttribute("value"));
    expect(mid).toBeLessThan(100);
    expect(await bar.getAttribute("aria-valuetext")).toBe(`${mid}%`);
    // (Chromium cannot read ::-webkit-progress-value styles, so measure the element's own pulse.)
    expect(await bar.evaluate((el) => getComputedStyle(el).animationName)).toBe("upload-pulse");
    await expect(page.getByRole("status").filter({ hasText: /Uploading image, (25|50|75)%/ })).toBeVisible();

    await expect(page.getByRole("progressbar", { name: "Upload complete" })).toHaveAttribute("value", "100", { timeout: 15_000 });
    await expect(page.getByRole("status").filter({ hasText: "Image uploaded." })).toBeVisible();
    await cdp.detach();

    const results = await new AxeBuilder({ page }).include(".upload-form").withTags(WCAG).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);

    const caption = `KRAFTON reviewed broadcasts and replays ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    const card = page.getByRole("article").filter({ hasText: caption });
    await expect(card.getByRole("img")).toHaveJSProperty("naturalWidth", 1000);
    await expect(page.getByRole("progressbar")).toHaveCount(0); // ImageUpload reset after posting
    expect(problems).toEqual([]);
});

test("Cancel upload aborts the in-flight FormData POST; nothing is stored", async ({ page, request }) => {
    const account = await createAccount(request, "Cancel Tester");
    await page.goto("/");
    await signIn(page, account);
    const before = await storeStats(page);
    await throttleUpload(page, 256 * 1024);

    await page.getByLabel(/^Choose image/).setInputFiles({ name: "big.png", mimeType: "image/png", buffer: makePng(800, 800) });
    const bar = page.getByRole("progressbar", { name: "Uploading image" });
    await expect.poll(async () => Number(await bar.getAttribute("value")), { timeout: 10_000 }).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Cancel upload" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Upload cancelled." })).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Post evidence" })).toBeEnabled();
    await expect(page.getByLabel(/^Choose image/)).toHaveValue("");
    const after = await storeStats(page);
    expect(after.uploads).toBe(before.uploads);
    expect(after.resources).toBe(before.resources);
});

test("reduced motion stops the progress animation", async ({ browser, request }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, await createAccount(request, "Calm Viewer"));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: 256 * 1024 });
    await page.getByLabel(/^Choose image/).setInputFiles({ name: "calm.png", mimeType: "image/png", buffer: makePng(600, 600) });
    const bar = page.getByRole("progressbar", { name: "Uploading image" });
    await expect(bar).toBeVisible();
    expect(await bar.evaluate((el) => el.classList.contains("is-active"))).toBe(true); // same state that animates normally
    expect(await bar.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    await page.getByRole("button", { name: "Cancel upload" }).click();
    await context.close();
});

test("Sprint 2 API matrix through the dev proxy: 401 without token, 400 for oversized or bad MIME", async ({ request }) => {
    expect((await request.post("/api/v2/media/sign-cloudinary", { data: { contentType: "image/png", size: 100 } })).status()).toBe(401);
    expect((await request.post("/api/v2/posts", { data: { caption: "x" } })).status()).toBe(401);

    const signUp = await request.post("http://127.0.0.1:9281/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key", {
        data: { email: `matrix-${Date.now()}@example.com`, password: "justice2026", returnSecureToken: true }
    });
    const { idToken } = (await signUp.json()) as { idToken: string };
    const auth = { Authorization: `Bearer ${idToken}` };
    const big = await request.post("/api/v2/media/sign-cloudinary", { headers: auth, data: { contentType: "image/png", size: 5 * 1024 * 1024 + 1 } });
    expect(big.status()).toBe(400);
    const svg = await request.post("/api/v2/media/sign-cloudinary", { headers: auth, data: { contentType: "image/svg+xml", size: 100 } });
    expect(svg.status()).toBe(400);
    const ok = await request.post("/api/v2/media/sign-cloudinary", { headers: auth, data: { contentType: "image/webp", size: 100 } });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ folder: "evidence-feed", ttl: 3600 });
});
