import { expect, test } from "@playwright/test";
import { PNG_1PX, STORE, createAccount, pusherStats, signIn, watchConsole } from "./helpers";

test("image goes browser → Cloudinary as signed native FormData, JSON metadata → API, delta reaches another browser", async ({ browser, request }) => {
    const baseline = (await pusherStats(request)).activeConnections;
    const account = await createAccount(request, "Delta Poster");
    const poster = await browser.newPage();
    const observer = await browser.newPage();
    const problems = [poster, observer].map(watchConsole);

    // StrictMode (dev) mounts twice; the first GET is aborted. Count only completed ones.
    const observerFeedGets: string[] = [];
    observer.on("requestfinished", (req) => {
        if (req.method() === "GET" && new URL(req.url()).pathname === "/api/v2/posts") observerFeedGets.push(req.url());
    });
    const apiBodies: { url: string; contentType: string; bytes: number }[] = [];
    poster.on("request", (req) => {
        if (new URL(req.url()).pathname.startsWith("/api/") && req.method() === "POST") {
            apiBodies.push({ url: req.url(), contentType: req.headers()["content-type"] ?? "", bytes: req.postDataBuffer()?.length ?? 0 });
        }
    });

    await observer.goto("/");
    await expect(observer.getByText("No evidence has been posted yet.").or(observer.getByRole("list", { name: "Evidence posts" }))).toBeVisible();
    await poster.goto("/");
    await signIn(poster, account);
    await expect.poll(async () => (await pusherStats(request)).channels["evidence-feed"]).toBeGreaterThanOrEqual(2);

    const caption = `Second KRAFTON notice named both players ${Date.now()}`;
    await poster.getByLabel("Caption").fill(caption);
    await poster.getByLabel("Source link (optional)").fill("https://www.invenglobal.com/datalab/articles/26248");
    const upload = poster.waitForRequest((req) => req.method() === "POST" && req.url() === `${STORE}/v1_1/demo-hw4/image/upload`);
    await poster.getByLabel(/^Choose image/).setInputFiles({ name: "frame.png", mimeType: "image/png", buffer: PNG_1PX });
    const sent = await upload;
    expect(sent.headers()["content-type"]).toMatch(/^multipart\/form-data; boundary=/); // native FormData
    expect(sent.headers()["authorization"]).toBeUndefined(); // the Firebase token never goes to Cloudinary
    expect((await sent.response())?.status()).toBe(200);
    // Playwright cannot read multipart bodies with a Blob, so ask the stand-in what it received.
    const stats = (await (await request.get(`${STORE}/_stats`)).json()) as { lastUploadFields: string[] };
    expect(stats.lastUploadFields).toEqual(["allowed_formats", "api_key", "file", "folder", "overwrite", "public_id", "signature", "timestamp"]);
    await expect(poster.getByRole("status").filter({ hasText: "Image uploaded." })).toBeVisible();
    await poster.getByRole("button", { name: "Post evidence" }).click();

    await expect(poster.getByRole("status").filter({ hasText: "Evidence posted." })).toBeVisible();
    // Express only ever saw small JSON bodies: no multipart, no image bytes.
    expect(apiBodies.map((b) => new URL(b.url).pathname)).toEqual(["/api/v2/media/sign-cloudinary", "/api/v2/posts"]);
    for (const body of apiBodies) {
        expect(body.contentType).toBe("application/json");
        expect(body.bytes).toBeLessThan(1024);
    }

    const posterCard = poster.getByRole("article").filter({ hasText: caption });
    await expect(posterCard).toHaveCount(1);
    const img = posterCard.getByRole("img");
    await expect(img).toHaveAttribute("src", new RegExp(`^${STORE}/demo-hw4/image/upload/v\\d+/evidence-feed/`));
    await expect(img).toHaveJSProperty("naturalWidth", 1);

    const observerCard = observer.getByRole("article").filter({ hasText: caption });
    await expect(observerCard).toHaveCount(1);
    await expect(observerCard.getByRole("heading", { name: "Delta Poster" })).toBeVisible();
    expect(observerFeedGets).toHaveLength(1);

    expect(problems.flat()).toEqual([]);
    await poster.close();
    await observer.close();
    await expect.poll(async () => (await pusherStats(request)).activeConnections).toBe(baseline);
});

test("closing a page disconnects its Pusher socket (no leaked connections)", async ({ browser, request }) => {
    const before = (await pusherStats(request)).activeConnections;
    const pages = await Promise.all([browser.newPage(), browser.newPage()]);
    await Promise.all(pages.map((p) => p.goto("/")));
    await expect.poll(async () => (await pusherStats(request)).activeConnections).toBe(before + 2);

    // In-app unmount: reloading tears the root down; the socket count must not grow.
    await pages[0]!.reload();
    await expect.poll(async () => (await pusherStats(request)).activeConnections).toBe(before + 2);

    await Promise.all(pages.map((p) => p.close()));
    await expect.poll(async () => (await pusherStats(request)).activeConnections).toBe(before);
});

test("the API rejects unauthenticated sign and post requests with 401", async ({ request }) => {
    expect((await request.post("/api/v2/media/sign-cloudinary", { data: { contentType: "image/png", size: 10 } })).status()).toBe(401);
    expect((await request.post("/api/v2/posts", { data: { caption: "no token" } })).status()).toBe(401);
});

test("a script disguised as a PNG is refused by Cloudinary and never becomes a post", async ({ page, request }) => {
    const account = await createAccount(request, "Disguise Tester");
    await page.goto("/");
    await signIn(page, account);
    const before = (await (await request.get(`${STORE}/_stats`)).json()) as { resources: number; rejected: number };

    await page.getByLabel(/^Choose image/).setInputFiles({
        name: "evidence.png",
        mimeType: "image/png",
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')
    });
    await expect(page.getByRole("alert").filter({ hasText: "The image was refused: Invalid image file." })).toBeVisible();
    const caption = `Disguised upload ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByRole("button", { name: "Post evidence" }).click();
    // The post goes out text-only: the refused image is not attached.
    const card = page.getByRole("article").filter({ hasText: caption });
    await expect(card).toHaveCount(1);
    await expect(card.getByRole("img")).toHaveCount(0);
    const after = (await (await request.get(`${STORE}/_stats`)).json()) as { resources: number; rejected: number };
    expect(after.resources).toBe(before.resources);
    expect(after.rejected).toBe(before.rejected + 1);
});
