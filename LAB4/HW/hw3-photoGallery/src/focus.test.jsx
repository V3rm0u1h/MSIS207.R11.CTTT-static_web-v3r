import { readFileSync } from "node:fs";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { createRoutes } from "./routes.jsx";

function renderAt(path) {
    const router = createMemoryRouter(createRoutes(), { initialEntries: [path] });
    render(<RouterProvider router={router} />);
    return router;
}

const dialog = () => document.querySelector("dialog");
const flushClose = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const tile = (id) => document.querySelector(`[data-photo-link="${id}"]`);

async function openFromGrid(user, name) {
    await user.click(await screen.findByRole("link", { name }));
    return within(dialog());
}

describe("WCAG 2.4.3 focus order: opening", () => {
    it("moves focus into the dialog, onto the Close button", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/backstage");
        const view = await openFromGrid(user, /coach sketches/);
        expect(view.getByRole("button", { name: /Close/ })).toHaveFocus();
    });

    it("a deep link also starts with focus in the dialog", async () => {
        renderAt("/gallery?photoId=trophy-lift");
        await screen.findByRole("heading", { name: "Trophy lift" });
        expect(within(dialog()).getByRole("button", { name: /Close/ })).toHaveFocus();
    });
});

describe("WCAG 2.4.3 focus order: closing returns focus to a sensible place", () => {
    it("Close → focus back on the thumbnail that opened it", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/backstage");
        const view = await openFromGrid(user, /coach sketches/);
        await user.click(view.getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(tile("coach-talk")).toHaveFocus());
    });

    it("after Next, focus returns to the tile of the photo now shown (not the one clicked)", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/backstage");
        const view = await openFromGrid(user, /warm-up room/i);
        await user.click(view.getByRole("button", { name: /Next photo/ }));
        expect(view.getByRole("heading", { name: "Coach talk" })).toBeInTheDocument();
        await user.keyboard("{Escape}");
        await flushClose();
        await waitFor(() => expect(tile("coach-talk")).toHaveFocus());
    });

    it("after a deep link (nothing was clicked), focus goes to the photo's tile, not <body>", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/fan-zone?photoId=pan-giveaway");
        await user.click(within(dialog()).getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(tile("pan-giveaway")).toHaveFocus());
    });

    it("if the photo's tile is not in this album, focus goes to the album heading", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/backstage?photoId=trophy-lift");
        await user.click(within(dialog()).getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(screen.getByRole("heading", { name: /Backstage/, level: 2 })).toHaveFocus());
    });
});

describe("edge cases found in review", () => {
    it("on the 404 album page (no tile, no album heading) focus returns to the gallery title, not <body>", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/nope?photoId=trophy-lift");
        await user.click(within(dialog()).getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(document.activeElement).not.toBe(document.body));
        expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    });

    it("the photo description is announced once (caption does not repeat the alt text)", async () => {
        renderAt("/gallery?photoId=referee-check");
        const figure = await within(dialog()).findByRole("figure");
        const alt = within(figure).getByRole("img").getAttribute("alt");
        const captionText = figure.querySelector("figcaption").textContent;
        expect(captionText).not.toContain(alt);
    });
});

describe("Prev / Next inside the dialog", () => {
    it("← / → step through the album, replacing the URL (no history spam), with wrap-around", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery/backstage");
        const view = await openFromGrid(user, /warm-up room/i);
        expect(view.getByRole("status")).toHaveTextContent("Photo 1 of 3 in Backstage");
        await user.keyboard("{ArrowRight}");
        expect(router.state.location.search).toBe("?photoId=coach-talk");
        expect(router.state.historyAction).toBe("REPLACE");
        await user.keyboard("{ArrowRight}{ArrowRight}"); // 3 → wraps to 1
        expect(view.getByRole("status")).toHaveTextContent("Photo 1 of 3 in Backstage");
        await user.keyboard("{ArrowLeft}");
        expect(view.getByRole("heading", { name: "Referee check" })).toBeInTheDocument();
    });

    it("after stepping, one Close still goes back to the grid entry", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery/backstage");
        const view = await openFromGrid(user, /warm-up room/i);
        await user.keyboard("{ArrowRight}{ArrowRight}");
        await user.click(view.getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(router.state.location.search).toBe(""));
        expect(router.state.location.pathname).toBe("/gallery/backstage");
        expect(dialog().open).toBe(false);
    });

    it("the Next button keeps focus while the photo changes", async () => {
        const user = userEvent.setup();
        renderAt("/gallery/fan-zone");
        const view = await openFromGrid(user, /cosplay/);
        const next = view.getByRole("button", { name: /Next photo/ });
        await user.click(next);
        await user.click(next);
        expect(view.getByRole("button", { name: /Next photo/ })).toHaveFocus();
        expect(view.getByRole("heading", { name: "Chicken dinner" })).toBeInTheDocument();
    });

    it("modifier + arrow is left to the browser", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery/backstage");
        await openFromGrid(user, /warm-up room/i);
        await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
        expect(router.state.location.search).toBe("?photoId=warmup-room");
    });
});

describe("Project Rules (dialog components)", () => {
    const code = (file) => readFileSync(`src/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{\/\*[\s\S]*?\*\/\}/gm, "");
    it("Rules 1 & 3: no div, innerHTML or dangerouslySetInnerHTML", () => {
        const source = ["layouts/PhotoGalleryLayout.jsx", "components/PhotoViewer.jsx", "components/PhotoThumb.jsx"].map(code).join("\n");
        expect(source).not.toMatch(/<div\b/);
        expect(source).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });
});
