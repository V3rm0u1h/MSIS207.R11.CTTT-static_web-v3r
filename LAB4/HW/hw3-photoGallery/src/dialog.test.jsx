import { StrictMode } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { createRoutes } from "./routes.jsx";

function renderAt(path, { strict = false } = {}) {
    const router = createMemoryRouter(createRoutes(), { initialEntries: [path] });
    const app = <RouterProvider router={router} />;
    render(strict ? <StrictMode>{app}</StrictMode> : app);
    return router;
}

const dialog = () => document.querySelector("dialog");
const search = (router) => router.state.location.search;
/** The close event is queued as a task (as in browsers): let it run. */
const flushClose = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("URL ⇄ <dialog> synchronisation (slide 30)", () => {
    it("a deep link with ?photoId opens the dialog with that photo", async () => {
        renderAt("/gallery?photoId=trophy-lift");
        expect(await screen.findByRole("heading", { name: "Trophy lift", level: 2 })).toBeInTheDocument();
        expect(dialog().open).toBe(true);
        expect(within(dialog()).getByRole("img")).toHaveAccessibleName(/winning squad raises the championship trophy/);
    });

    it("clicking a thumbnail pushes ?photoId and opens the dialog", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery/backstage");
        await user.click(await screen.findByRole("link", { name: /Players check their headsets/ }));
        expect(search(router)).toBe("?photoId=warmup-room");
        expect(router.state.historyAction).toBe("PUSH");
        expect(dialog().open).toBe(true);
        expect(within(dialog()).getByRole("heading", { name: "Warm-up room" })).toBeInTheDocument();
    });

    it("the Close button closes the dialog and goes back to the URL without photoId", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery/backstage");
        await user.click(await screen.findByRole("link", { name: /coach sketches/ }));
        await user.click(within(dialog()).getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(search(router)).toBe(""));
        expect(router.state.historyAction).toBe("POP"); // went back, no extra entry
        expect(dialog().open).toBe(false);
    });

    it("Escape closes the dialog and syncs the URL", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery");
        await user.click(await screen.findByRole("link", { name: /airdrop lands/ }));
        within(dialog()).getByRole("button", { name: /Close/ }).focus();
        await user.keyboard("{Escape}");
        await flushClose();
        await waitFor(() => expect(search(router)).toBe(""));
    });

    it("the browser Back button closes the dialog (the URL drives it)", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery");
        await user.click(await screen.findByRole("link", { name: /Two casters/ }));
        expect(dialog().open).toBe(true);
        await act(() => router.navigate(-1));
        expect(search(router)).toBe("");
        expect(dialog().open).toBe(false);
    });

    it("closing a deep-linked photo replaces the URL and keeps other parameters", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery/fan-zone?view=compact&photoId=pan-giveaway");
        await user.click(within(dialog()).getByRole("button", { name: /Close/ }));
        await flushClose();
        await waitFor(() => expect(search(router)).toBe("?view=compact"));
        expect(router.state.historyAction).toBe("REPLACE");
        expect(router.state.location.pathname).toBe("/gallery/fan-zone");
    });

    it("thumbnail links keep other query parameters", async () => {
        renderAt("/gallery?view=compact");
        const link = await screen.findByRole("link", { name: /trophy/ });
        expect(link).toHaveAttribute("href", "/gallery?view=compact&photoId=trophy-lift");
    });

    it("an unknown or malformed photoId shows an alert, never opens, never echoes the id", async () => {
        const user = userEvent.setup();
        const router = renderAt("/gallery?photoId=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E");
        expect(await screen.findByRole("alert")).toHaveTextContent("That photo does not exist.");
        expect(dialog().open).toBe(false);
        expect(screen.queryByText(/onerror/)).toBeNull();
        await user.click(screen.getByRole("link", { name: "Dismiss" }));
        expect(search(router)).toBe("");
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("Strict Mode's double effect does not call showModal() twice (InvalidStateError)", async () => {
        renderAt("/gallery?photoId=final-circle", { strict: true });
        expect(await screen.findByRole("heading", { name: "The final circle" })).toBeInTheDocument();
        expect(dialog().open).toBe(true);
    });

    it("switching photos via the URL while open keeps one open dialog", async () => {
        const router = renderAt("/gallery?photoId=final-circle");
        await act(() => router.navigate("/gallery?photoId=trophy-lift"));
        expect(dialog().open).toBe(true);
        expect(within(dialog()).getByRole("heading", { name: "Trophy lift" })).toBeInTheDocument();
        expect(document.querySelectorAll("dialog")).toHaveLength(1);
    });
});
