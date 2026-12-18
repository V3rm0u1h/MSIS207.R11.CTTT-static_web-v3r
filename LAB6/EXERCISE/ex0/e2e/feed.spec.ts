import { expect, test } from "@playwright/test";
import { PNG_1PX, createAccount, pusherStats, signIn, watchConsole } from "./helpers";

test("FormData upload reaches another browser as a Pusher delta, without refetching /api/posts", async ({ browser, request }) => {
    const baseline = (await pusherStats(request)).activeConnections;
    const account = await createAccount(request, "Delta Poster");
    const poster = await browser.newPage();
    const observer = await browser.newPage();
    const problems = [...[poster, observer].map(watchConsole)];

    const observerFeedGets: string[] = [];
    // StrictMode (dev) mounts twice; the first GET is aborted. Count only completed ones.
    observer.on("requestfinished", (req) => {
        if (req.method() === "GET" && new URL(req.url()).pathname === "/api/posts") observerFeedGets.push(req.url());
    });

    await observer.goto("/");
    await expect(observer.getByText("No evidence has been posted yet.").or(observer.getByRole("list", { name: "Evidence posts" }))).toBeVisible();
    await poster.goto("/");
    await signIn(poster, account);
    await expect.poll(async () => (await pusherStats(request)).channels["evidence-feed"]).toBeGreaterThanOrEqual(2);

    const caption = `Second KRAFTON notice named both players ${Date.now()}`;
    await poster.getByLabel("Caption").fill(caption);
    await poster.getByLabel("Source link (optional)").fill("https://www.invenglobal.com/datalab/articles/26248");
    await poster.getByLabel(/^Image/).setInputFiles({ name: "frame.png", mimeType: "image/png", buffer: PNG_1PX });

    const upload = poster.waitForRequest((req) => req.method() === "POST" && new URL(req.url()).pathname === "/api/posts");
    await poster.getByRole("button", { name: "Post evidence" }).click();
    const sent = await upload;
    expect(sent.headers()["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
    expect(sent.headers()["authorization"]).toMatch(/^Bearer [\w.-]+$/);

    await expect(poster.getByRole("status").filter({ hasText: "Evidence posted." })).toBeVisible();
    // Uploader got it from the HTTP response AND the Pusher echo: still exactly one card.
    const posterCard = poster.getByRole("article").filter({ hasText: caption });
    await expect(posterCard).toHaveCount(1);
    await expect(posterCard.getByRole("img")).toHaveJSProperty("naturalWidth", 1);

    const observerCard = observer.getByRole("article").filter({ hasText: caption });
    await expect(observerCard).toHaveCount(1);
    await expect(observerCard.getByRole("heading", { name: "Delta Poster" })).toBeVisible();
    expect(observerFeedGets).toHaveLength(1); // the initial load only

    await expect(posterCard.getByRole("button", { name: "Share Delta Poster's evidence" })).toBeVisible();
    expect(problems.flat()).toEqual([]);
    await poster.close();
    await observer.close();
    // Leave the stack as found: both sockets must actually close.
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

test("server rejects an unauthenticated multipart post with 401", async ({ request }) => {
    const res = await request.post("/api/posts", { multipart: { caption: "no token" } });
    expect(res.status()).toBe(401);
});
