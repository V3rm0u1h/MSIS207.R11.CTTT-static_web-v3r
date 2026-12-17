import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { assertDossier, dossiers, findDossier } from "./data/dossiers.js";
import { createRoutes } from "./routes.jsx";

function renderAt(path, records = dossiers) {
    const router = createMemoryRouter(createRoutes(records), { initialEntries: [path] });
    render(<RouterProvider router={router} />);
    return router;
}

const nav = () => screen.getByRole("navigation", { name: "Player dossiers" });

describe("dossier routing (/dossier/:playerID)", () => {
    it("redirects / and unknown top-level paths to /dossier", async () => {
        const router = renderAt("/");
        expect(await screen.findByRole("heading", { name: "Open fair-play cases" })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/dossier");
    });

    it.each(["himass", "tanvuu", "lanhcanh"])("renders the %s dossier from useParams", async (playerID) => {
        renderAt(`/dossier/${playerID}`);
        const record = findDossier(dossiers, playerID);
        const article = await screen.findByRole("article", { name: record.handle });
        expect(within(article).getByText(record.caseNumber)).toBeInTheDocument();
        expect(article.dataset.playerId).toBe(playerID);
    });

    it("navigates with the sidebar and marks only the current link active", async () => {
        const user = userEvent.setup();
        renderAt("/dossier");
        await user.click(within(nav()).getByRole("link", { name: "TanVuu" }));
        expect(await screen.findByRole("article", { name: "TanVuu" })).toBeInTheDocument();
        expect(within(nav()).getByRole("link", { name: "TanVuu" })).toHaveAttribute("aria-current", "page");
        expect(within(nav()).getByRole("link", { name: "All cases" })).not.toHaveAttribute("aria-current");
        // The layout (sidebar) stayed mounted: only the Outlet changed.
        expect(nav()).toBeInTheDocument();
    });

    it.each([
        ["an unknown id", "/dossier/nobody"],
        ["wrong case", "/dossier/HIMASS"],
        ["an encoded script", "/dossier/%3Cscript%3Ealert(1)%3C%2Fscript%3E"],
        ["a deeper path", "/dossier/himass/extra"]
    ])("shows the 404 alert for %s, inside the layout", async (_, path) => {
        renderAt(path);
        expect(await screen.findByRole("alert")).toHaveTextContent("404: Player Dossier Not Found");
        expect(nav()).toBeInTheDocument();
        expect(document.body.innerHTML).not.toContain("<script>");
        expect(screen.queryByText(/alert\(1\)/)).toBeNull();
    });

    it("a render error in a dossier hits the route error boundary, not a blank page", async () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        // A record that passes find() but breaks while rendering.
        const broken = dossiers.map((d) => (d.playerID === "himass" ? { ...d, filedAt: "not a date" } : d));
        renderAt("/dossier/himass", broken);
        expect(await screen.findByRole("alert")).toHaveTextContent("could not be displayed");
        expect(nav()).toBeInTheDocument();
        spy.mockRestore();
    });

    it("invalid dossier data as a whole falls back to the root error boundary", async () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        renderAt("/dossier", [{ playerID: "<b>", handle: "x" }]);
        expect(await screen.findByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Back to all cases" })).toHaveAttribute("href", "/dossier");
        spy.mockRestore();
    });
});

describe("dossier data (Rule 2)", () => {
    const valid = dossiers[0];
    it.each([
        ["null", null],
        ["bad playerID", { ...valid, playerID: "../etc" }],
        ["unknown status", { ...valid, status: "BANNED" }],
        ["bad date", { ...valid, filedAt: "yesterday" }],
        ["deadline before filing", { ...valid, slaDeadline: "2020-01-01T00:00:00Z" }],
        ["empty handle", { ...valid, handle: "" }]
    ])("rejects %s", (_, record) => {
        expect(() => assertDossier(record)).toThrow(TypeError);
    });

    it("findDossier is exact and rejects non-strings", () => {
        expect(findDossier(dossiers, "himass")?.handle).toBe("Himass");
        expect(findDossier(dossiers, "himas")).toBeUndefined();
        expect(findDossier(dossiers, undefined)).toBeUndefined();
        expect(findDossier(dossiers, { playerID: "himass" })).toBeUndefined();
    });
});

describe("Project Rules", () => {
    const SOURCES = [
        "layouts/DossierLayout.jsx", "pages/DossierDetail.jsx", "pages/DossierIndex.jsx", "components/RouteErrorBoundary.jsx"
    ].map((file) => readFileSync(`src/${file}`, "utf8")).join("\n");

    it("Rules 1 & 3: no div, innerHTML or dangerouslySetInnerHTML", () => {
        expect(SOURCES).not.toMatch(/<div\b/);
        expect(SOURCES).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });

    it("Rule 4: sidebar order equals data order", async () => {
        renderAt("/dossier");
        const links = within(await screen.findByRole("navigation", { name: "Player dossiers" })).getAllByRole("link");
        expect(links.map((a) => a.textContent)).toEqual(["All cases", ...dossiers.map((d) => d.handle)]);
    });
});
