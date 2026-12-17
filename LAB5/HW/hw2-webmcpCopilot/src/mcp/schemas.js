// Zod input schemas for the three WebMCP tools. They are the single source
// of truth: the same object validates the input inside execute() and is
// converted to the JSON Schema that agents see (z.toJSONSchema). Every object
// is strict, so an injected extra key ("bypassConsent": true) is rejected,
// not ignored.
import { z } from "zod";
import { PLAYER_TAGS, STAGES } from "../context/appReducer";

export const PlayerTag = z.enum(PLAYER_TAGS);
export const StageId = z.enum(STAGES.map((s) => s.id));
export const ReelId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid reel id");

export const REMEDIES = Object.freeze(["proportionality-review", "evidence-review", "reinstatement-hearing"]);
export const SUMMARY_MIN = 40;
export const SUMMARY_MAX = 1200;

export const QueryEvidenceTelemetryInput = z.strictObject({
    player: PlayerTag.optional().describe("Filter by player tag"),
    stage: StageId.optional().describe("Filter by PUBG Asia Stars 2026 match day"),
    reelId: ReelId.optional().describe("Return a single reel")
});

export const CompareBanTimelineInput = z.strictObject({
    player: PlayerTag.describe("Player whose handcam clips are compared with the official ban log"),
    reelId: ReelId.optional().describe("Compare a single reel only")
});

export const DraftCommunityAppealInput = z.strictObject({
    player: PlayerTag.describe("Player the appeal is about"),
    reelIds: z
        .array(ReelId)
        .min(1)
        .max(5)
        .refine((ids) => new Set(ids).size === ids.length, "reelIds must be unique")
        .describe("1-5 evidence reel ids cited by the appeal"),
    requestedRemedy: z.enum(REMEDIES).describe("What the appeal asks KRAFTON to do"),
    summary: z.string().min(SUMMARY_MIN).max(SUMMARY_MAX).describe("Plain-text appeal summary (no markup, no links)")
});

/** JSON Schema for registerTool({ inputSchema }). */
export const toInputSchema = (schema) => z.toJSONSchema(schema, { target: "draft-2020-12" });

/** Short, agent-readable error text (never echoes the raw input back). */
export function formatIssues(error) {
    return error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ");
}
