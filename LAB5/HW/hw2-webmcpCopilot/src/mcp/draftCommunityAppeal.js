// State-mutating WebMCP tool (annotations.readOnlyHint: false).
// Order of operations, fail-closed at every step:
//   1. sanitize the free text, then validate the WHOLE input with the strict
//      Zod schema; an invalid call returns isError before any UI or network;
//   2. ask the human through client.requestUserInteraction(), showing the
//      exact sanitized text plus any injection warnings;
//   3. only on an explicit `true`, POST the draft (a draft, never published).
import { postAppealDraft } from "../api/appealsApi";
import { detectInjectionSignals, hasMarkupOrLink, sanitizeText } from "../lib/sanitize";
import { requestConsent } from "./consentStore";
import { DraftCommunityAppealInput, formatIssues, toInputSchema } from "./schemas";
import { errorResult, textResult } from "./mcpResult";

const REMEDY_LABELS = {
    "proportionality-review": "Proportionality review of the sanction",
    "evidence-review": "Review of the evidence",
    "reinstatement-hearing": "Reinstatement hearing"
};

export function parseDraftInput(input) {
    const raw = input !== null && typeof input === "object" ? input : {};
    const candidate = typeof raw.summary === "string" ? { ...raw, summary: sanitizeText(raw.summary, { multiline: true }) } : raw;
    const parsed = DraftCommunityAppealInput.safeParse(candidate);
    if (!parsed.success) return { ok: false, message: formatIssues(parsed.error) };
    if (hasMarkupOrLink(parsed.data.summary)) return { ok: false, message: "summary: must not contain markup or links" };
    return { ok: true, data: parsed.data };
}

export function createDraftCommunityAppealTool({ post = postAppealDraft, confirm = requestConsent } = {}) {
    return {
        name: "draftCommunityAppeal",
        description:
            "Saves a community appeal DRAFT about the Himass/TanVuu ban, citing 1-5 evidence reels. State-mutating: the user must approve the exact text in a confirmation dialog first. Plain text only (no markup, no links).",
        inputSchema: toInputSchema(DraftCommunityAppealInput),
        annotations: { readOnlyHint: false },
        async execute(input, client) {
            const parsed = parseDraftInput(input);
            if (!parsed.ok) return errorResult(`Invalid input: ${parsed.message}`);
            const draft = parsed.data;

            if (typeof client?.requestUserInteraction !== "function") {
                throw new Error("Human confirmation is unavailable; nothing was saved");
            }
            // Mandatory human-in-the-loop consent before committing state.
            const approved = await client.requestUserInteraction(() =>
                confirm({
                    title: "Save this community appeal draft?",
                    details: [
                        ["Player", draft.player],
                        ["Evidence reels", draft.reelIds.join(", ")],
                        ["Requested remedy", REMEDY_LABELS[draft.requestedRemedy]]
                    ],
                    body: draft.summary,
                    warnings: detectInjectionSignals(draft.summary)
                })
            );
            if (approved !== true) throw new Error("Action canceled by user");

            const saved = await post({ ...draft, origin: "agent" });
            return textResult({ drafted: true, id: saved._id, status: saved.status, createdAt: saved.createdAt });
        }
    };
}

export { REMEDY_LABELS };
