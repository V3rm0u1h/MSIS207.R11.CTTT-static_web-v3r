import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { assertGallery, findPhoto, gallery } from "./data/photos.js";
import { createRoutes } from "./routes.jsx";

export function renderAt(path) {
    const router = createMemoryRouter(createRoutes(), { initialEntries: [path] });
    render(<RouterProvider router={router} />);
    return router;
}


describe("gallery routes", () => {
    it("redirects / to /gallery and shows every photo in data order", async () => {
        const router = renderAt("/");
        expect(await screen.findByRole("heading", { name: /All photos/ })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/gallery");
        const alts = screen.getAllByRole("img").map((img) => img.getAttribute("alt"));
        expect(alts).toEqual(gallery.photos.map((p) => p.alt));
    });

    it("/gallery/:albumId shows only that album, with the album link active", async () => {
        renderAt("/gallery/backstage");
        expect(await screen.findByRole("heading", { name: /Backstage/ })).toHaveTextContent("(3 photos)");
        expect(screen.getAllByRole("img")).toHaveLength(3);
        const nav = screen.getByRole("navigation", { name: "Albums" });
        expect(within(nav).getByRole("link", { name: "Backstage" })).toHaveAttribute("aria-current", "page");
    });

    it("an unknown album shows a 404 alert inside the layout", async () => {
        renderAt("/gallery/%3Cscript%3E");
        expect(await screen.findByRole("alert")).toHaveTextContent("404: This album does not exist.");
        expect(screen.getByRole("navigation", { name: "Albums" })).toBeInTheDocument();
        expect(screen.queryByText(/script/)).toBeNull();
    });

    it("switching albums keeps the layout mounted", async () => {
        const user = userEvent.setup();
        renderAt("/gallery");
        const nav = await screen.findByRole("navigation", { name: "Albums" });
        await user.click(within(nav).getByRole("link", { name: "Fan Zone" }));
        expect(await screen.findByRole("heading", { name: /Fan Zone/ })).toBeInTheDocument();
        expect(screen.getByRole("navigation", { name: "Albums" })).toBe(nav);
    });

    it("every image reserves its box (width/height) and lazy-loads", async () => {
        renderAt("/gallery");
        for (const img of await screen.findAllByRole("img")) {
            expect(img).toHaveAttribute("width", "1200");
            expect(img).toHaveAttribute("height", "800");
            expect(img).toHaveAttribute("loading", "lazy");
        }
    });
});

describe("gallery data (Rule 2)", () => {
    const album = { id: "a", title: "A" };
    const photo = { id: "p", albumId: "a", title: "T", alt: "Alt", credit: "C", src: "/photos/p.svg", width: 10, height: 10 };
    it.each([
        ["unknown album", { ...photo, albumId: "zzz" }],
        ["remote src", { ...photo, src: "https://evil.example/x.svg" }],
        ["javascript src", { ...photo, src: "javascript:alert(1)" }],
        ["missing alt", { ...photo, alt: "" }],
        ["zero width", { ...photo, width: 0 }],
        ["bad id", { ...photo, id: "P 1" }]
    ])("rejects %s", (_, bad) => {
        expect(() => assertGallery({ albums: [album], photos: [bad] })).toThrow(TypeError);
    });

    it("rejects duplicate ids and finds photos exactly", () => {
        expect(() => assertGallery({ albums: [album], photos: [photo, photo] })).toThrow(/Duplicate/);
        expect(findPhoto(gallery.photos, "trophy-lift")?.title).toBe("Trophy lift");
        expect(findPhoto(gallery.photos, "trophy")).toBeUndefined();
        expect(findPhoto(gallery.photos, null)).toBeUndefined();
    });
});

describe("Project Rules", () => {
    const code = (file) => readFileSync(`src/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{\/\*[\s\S]*?\*\/\}/gm, "");
    const FILES = ["layouts/PhotoGalleryLayout.jsx", "pages/AlbumGrid.jsx", "components/PhotoThumb.jsx"];

    it("Rules 1 & 3: no div, innerHTML or dangerouslySetInnerHTML", () => {
        const source = FILES.map(code).join("\n");
        expect(source).not.toMatch(/<div\b/);
        expect(source).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });

    it("Rule 4: the album nav follows data order", async () => {
        renderAt("/gallery");
        const links = within(await screen.findByRole("navigation", { name: "Albums" })).getAllByRole("link");
        expect(links.map((a) => a.textContent)).toEqual(["All photos", ...gallery.albums.map((a) => a.title)]);
    });
});
