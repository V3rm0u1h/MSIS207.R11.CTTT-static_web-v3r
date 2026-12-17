import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppealSection from "../components/AppealSection.jsx";
import { dossiers, findDossier } from "../data/dossiers.js";
import { createRoutes } from "../routes.jsx";
import InputField from "./InputField.jsx";

const HIMASS = findDossier(dossiers, "himass");
const VALID = {
    appellant: "Himass",
    email: "himass@example.com",
    matchId: "PVS-R3-M07",
    statement: "The recoil flag came from a known mouse firmware issue, replay attached."
};

function renderSection(props = {}) {
    const onAppeal = props.onAppeal ?? vi.fn();
    render(<AppealSection player={HIMASS} {...props} onAppeal={onAppeal} />);
    return onAppeal;
}

async function fillValid(user, overrides = {}) {
    const values = { ...VALID, ...overrides };
    await user.type(screen.getByLabelText(/Your name or handle/), values.appellant);
    await user.type(screen.getByLabelText(/Contact email/), values.email);
    await user.type(screen.getByLabelText(/Match ID/), values.matchId);
    await user.type(screen.getByLabelText(/Appeal statement/), values.statement);
}

afterEach(() => vi.useRealTimers());

describe("real-time derived validation", () => {
    it("shows no error before a field is left, then validates live on every keystroke", async () => {
        const user = userEvent.setup();
        renderSection();
        const email = screen.getByLabelText(/Contact email/);
        await user.type(email, "himass");
        expect(screen.queryByRole("alert")).toBeNull(); // not touched yet
        await user.tab();
        expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address");
        expect(email).toHaveAttribute("aria-invalid", "true");
        await user.click(email);
        await user.type(email, "@example.com");
        // Derived in the same render as the keystroke: no stale error left.
        // Derived in the same render as the keystroke: no stale error left on
        // this field. (Tabbing out of the empty Match ID field touched it, so
        // ITS "required" error is correctly visible now; check our field only.)
        expect(email).toHaveAttribute("aria-invalid", "false");
        expect(email).not.toHaveAttribute("aria-describedby");
        expect(screen.getByRole("alert")).toHaveTextContent("Match ID is required");
    });

    it("links each error to its input with aria-describedby (plus the hint)", async () => {
        const user = userEvent.setup();
        renderSection();
        const matchId = screen.getByLabelText(/Match ID/);
        await user.type(matchId, "PVS-R1-M01");
        await user.tab();
        const error = screen.getByRole("alert");
        expect(error).toHaveTextContent("This case concerns match PVS-R3-M07");
        const ids = matchId.getAttribute("aria-describedby").split(" ");
        expect(ids).toContain(error.id);
        expect(ids).toHaveLength(2);
        expect(matchId).toHaveAccessibleDescription(/Case FP-2026-041 concerns PVS-R3-M07\. .*This case concerns/);
    });

    it("rejects a non-https evidence link such as javascript:", async () => {
        const user = userEvent.setup();
        renderSection();
        await user.type(screen.getByLabelText(/Evidence link/), "javascript:alert(1)");
        await user.tab();
        expect(screen.getByRole("alert")).toHaveTextContent("Enter a full https:// link");
    });
});

describe("submission", () => {
    it("an invalid submit shows every error, focuses the first invalid field, and does not submit", async () => {
        const user = userEvent.setup();
        const onAppeal = renderSection();
        await user.type(screen.getByLabelText(/Contact email/), "a@b.co");
        await user.click(screen.getByRole("button", { name: "Submit appeal" }));
        expect(onAppeal).not.toHaveBeenCalled();
        expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
            "Your name or handle is required",
            "Match ID is required",
            "Appeal statement is required"
        ]);
        expect(screen.getByLabelText(/Your name or handle/)).toHaveFocus();
    });

    it("a valid submit passes a frozen snapshot and shows it in the <dl> inspector", async () => {
        const user = userEvent.setup();
        const onAppeal = renderSection();
        await fillValid(user);
        await user.click(screen.getByRole("button", { name: "Submit appeal" }));
        expect(onAppeal).toHaveBeenCalledTimes(1);
        const [player, snapshot] = onAppeal.mock.calls[0];
        expect(player.playerID).toBe("himass");
        expect(Object.isFrozen(snapshot)).toBe(true);
        expect(snapshot).toEqual({ ...VALID, evidenceUrl: "" });

        const inspector = screen.getByRole("region", { name: "Submitted appeal" });
        const terms = within(inspector).getAllByRole("term").map((dt) => dt.textContent);
        expect(terms).toEqual(["appellant", "email", "matchId", "evidenceUrl", "statement"]);
        // A later edit does not change the submitted snapshot.
        await user.type(screen.getByLabelText(/Your name or handle/), "XYZ");
        expect(within(inspector).getByText("Himass")).toBeInTheDocument();
    });

    it("ignores a second submit while the first is still in flight", async () => {
        const user = userEvent.setup();
        let finish;
        const onAppeal = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
        renderSection({ onAppeal });
        await fillValid(user);
        const button = screen.getByRole("button", { name: "Submit appeal" });
        await user.click(button);
        expect(screen.getByRole("button", { name: "Submitting…" })).toHaveAttribute("aria-disabled", "true");
        await user.click(screen.getByRole("button", { name: "Submitting…" }));
        expect(onAppeal).toHaveBeenCalledTimes(1);
        await act(async () => finish());
        expect(screen.getByRole("button", { name: "Submit appeal" })).toBeInTheDocument();
    });

    it("an XSS payload in the statement is shown as text in the inspector (Rule 3)", async () => {
        const user = userEvent.setup();
        renderSection();
        const payload = "<img src=x onerror=alert(1)> this text is long enough to pass";
        await fillValid(user, { statement: payload });
        await user.click(screen.getByRole("button", { name: "Submit appeal" }));
        expect(screen.getByText(payload, { selector: "dd" })).toBeInTheDocument();
        expect(document.querySelector("img")).toBeNull();
    });
});

describe("SLA gate", () => {
    it("a closed case shows the closed notice instead of the form", () => {
        render(<AppealSection player={findDossier(dossiers, "lanhcanh")} />);
        expect(screen.queryByRole("form")).toBeNull();
        expect(screen.getByText(/window for case FP-2026-037 is closed/)).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent("SLA expired");
    });

    it("the form disappears the moment the SLA expires", () => {
        vi.useFakeTimers();
        vi.setSystemTime(Date.parse(HIMASS.slaDeadline) - 2000);
        render(<AppealSection player={HIMASS} />);
        expect(screen.getByRole("button", { name: "Submit appeal" })).toBeInTheDocument();
        expect(screen.getByTestId("sla-remaining")).toHaveTextContent("0d 00h 00m 02s");
        act(() => vi.advanceTimersByTime(2000));
        expect(screen.queryByRole("button", { name: "Submit appeal" })).toBeNull();
        expect(screen.getByTestId("sla-remaining")).toHaveTextContent("0d 00h 00m 00s");
    });
});

describe("routing integration", () => {
    it("switching dossiers starts a clean form (no values leak between players)", async () => {
        const user = userEvent.setup();
        const router = createMemoryRouter(createRoutes(), { initialEntries: ["/dossier/himass"] });
        render(<RouterProvider router={router} />);
        await user.type(await screen.findByLabelText(/Your name or handle/), "Leaky value");
        await user.click(screen.getByRole("link", { name: "TanVuu" }));
        expect(await screen.findByRole("heading", { name: "File an appeal for TanVuu" })).toBeInTheDocument();
        expect(screen.getByLabelText(/Your name or handle/)).toHaveValue("");
    });
});

describe("contract & Project Rules", () => {
    const FILES = ["form/SimpleForm.jsx", "form/InputField.jsx", "form/FormContext.js", "form/ShowData.jsx",
        "components/AppealForm.jsx", "components/AppealSection.jsx", "components/SlaCountdown.jsx"];
    // Comments are stripped: the rules apply to code, and the docs mention the words.
    const code = (file) => readFileSync(`src/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{\/\*[\s\S]*?\*\/\}/gm, "");
    const SOURCES = FILES.map(code).join("\n");

    it("the form engine uses zero useEffect (validation is derived in render)", () => {
        const FORM = FILES.slice(0, 5).map(code).join("\n");
        expect(FORM).not.toMatch(/useEffect/);
    });

    it("Rules 1 & 3: no div, innerHTML or dangerouslySetInnerHTML", () => {
        expect(SOURCES).not.toMatch(/<div\b/);
        expect(SOURCES).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });

    it("Rule 2: a field outside <SimpleForm> and a nameless field throw", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(() => render(<InputField name="x" label="X" />)).toThrow(/inside <SimpleForm>/);
        expect(() => render(<InputField label="X" />)).toThrow(TypeError);
        spy.mockRestore();
    });
});
