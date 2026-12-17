// Read-only WebMCP tools (annotations.readOnlyHint: true). GET requests only.
import { fetchReels } from "../api/reelsApi";
import { fetchCaseFile } from "../api/caseApi";
import { analyzeTelemetry, compareTimeline } from "./analysis";
import { CompareBanTimelineInput, QueryEvidenceTelemetryInput, formatIssues, toInputSchema } from "./schemas";
import { DATA_NOTICE, errorResult, textResult } from "./mcpResult";

export function createQueryEvidenceTelemetryTool({ getReels = fetchReels } = {}) {
    return {
        name: "queryEvidenceTelemetry",
        description:
            "Returns fps stability, vertical weapon recoil and audio/video desync metrics for the #JusticeForHimassTanVuu handcam evidence reels. Optional filters: player, stage, reelId. Read-only.",
        inputSchema: toInputSchema(QueryEvidenceTelemetryInput),
        annotations: { readOnlyHint: true },
        async execute(input = {}) {
            const parsed = QueryEvidenceTelemetryInput.safeParse(input ?? {});
            if (!parsed.success) return errorResult(`Invalid input: ${formatIssues(parsed.error)}`);
            const { player, stage, reelId } = parsed.data;
            let reels;
            try {
                reels = await getReels({ player, stage });
            } catch (err) {
                return errorResult(`Evidence service unavailable (${err.status ?? "network"})`);
            }
            const selected = reelId ? reels.filter((r) => r._id === reelId) : reels;
            if (reelId && selected.length === 0) return errorResult(`Unknown reelId: ${reelId}`);
            return textResult({ filters: parsed.data, ...analyzeTelemetry(selected), notice: DATA_NOTICE });
        }
    };
}

export function createCompareBanTimelineTool({ getReels = fetchReels, getCase = fetchCaseFile } = {}) {
    return {
        name: "compareBanTimeline",
        description:
            "Compares the official KRAFTON ban log (sourced notice dates, ruling 2026-09-23) against the 60 fps handcam POV clips of one player: phase of each clip, frame duration, desync in frames and provenance conflicts. Read-only.",
        inputSchema: toInputSchema(CompareBanTimelineInput),
        annotations: { readOnlyHint: true },
        async execute(input) {
            const parsed = CompareBanTimelineInput.safeParse(input ?? {});
            if (!parsed.success) return errorResult(`Invalid input: ${formatIssues(parsed.error)}`);
            const { player, reelId } = parsed.data;
            let caseFile;
            let reels;
            try {
                [caseFile, reels] = await Promise.all([getCase(), getReels({ player })]);
            } catch (err) {
                return errorResult(`Case service unavailable (${err.status ?? "network"})`);
            }
            const selected = reelId ? reels.filter((r) => r._id === reelId) : reels;
            if (reelId && selected.length === 0) return errorResult(`Unknown reelId for ${player}: ${reelId}`);
            return textResult({ ...compareTimeline(caseFile, selected, player), notice: DATA_NOTICE });
        }
    };
}
