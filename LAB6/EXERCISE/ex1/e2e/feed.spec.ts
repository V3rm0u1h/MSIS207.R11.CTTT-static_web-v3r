import { expect, test } from "@playwright/test";
import { PNG_1PX, STORE, createAccount, pusherStats, signIn, watchConsole } from "./helpers";

test("image goes browser → storage directly (presigned PUT), JSON metadata → API, delta reaches another browser", async ({ browser, request }) => {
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
    await poster.getByLabel(/^Choose image/).setInputFiles({ name: "frame.png", mimeType: "image/png", buffer: PNG_1PX });

    const storagePut = poster.waitForRequest((req) => req.method() === "PUT" && req.url().startsWith(`${STORE}/evidence/uploads/`));
    await poster.getByRole("button", { name: "Post evidence" }).click();
    const put = await storagePut;
    const putUrl = new URL(put.url());
    expect(putUrl.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
    expect(Number(putUrl.searchParams.get("X-Amz-Expires"))).toBeLessThanOrEqual(300);
    expect(put.headers()["content-type"]).toBe("image/png");
    expect(put.headers()["authorization"]).toBeUndefined(); // the Firebase token never goes to storage
    expect((await put.response())?.status()).toBe(200);

    await expect(poster.getByRole("status").filter({ hasText: "Evidence posted." })).toBeVisible();
    // Express only ever saw small JSON bodies: no multipart, no image bytes.
    expect(apiBodies.map((b) => new URL(b.url).pathname)).toEqual(["/api/v2/media/sign", "/api/v2/posts"]);
    for (const body of apiBodies) {
        expect(body.contentType).toBe("application/json");
        expect(body.bytes).toBeLessThan(1024);
    }

    const posterCard = poster.getByRole("article").filter({ hasText: caption });
    await expect(posterCard).toHaveCount(1);
    const img = posterCard.getByRole("img");
    await expect(img).toHaveAttribute("src", new RegExp(`^${STORE}/evidence/uploads/`));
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
    expect((await request.post("/api/v2/media/sign", { data: { contentType: "image/png", size: 10 } })).status()).toBe(401);
    expect((await request.post("/api/v2/posts", { data: { caption: "no token" } })).status()).toBe(401);
});

test("a script disguised as a PNG is uploaded to storage but rejected by magic bytes, and no post is created", async ({ page, request }) => {
    const account = await createAccount(request, "Disguise Tester");
    await page.goto("/");
    await signIn(page, account);
    const before = (await (await request.get(`${STORE}/_stats`)).json()) as { objects: number };

    const caption = `Disguised upload ${Date.now()}`;
    await page.getByLabel("Caption").fill(caption);
    await page.getByLabel(/^Choose image/).setInputFiles({
        name: "evidence.png",
        mimeType: "image/png",
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')
    });
    await page.getByRole("button", { name: "Post evidence" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "The uploaded file is not a valid JPEG, PNG or WebP image" })).toBeVisible();
    await expect(page.getByRole("article").filter({ hasText: caption })).toHaveCount(0);
    const after = (await (await request.get(`${STORE}/_stats`)).json()) as { objects: number };
    expect(after.objects).toBe(before.objects); // the rejected object was deleted again
});
