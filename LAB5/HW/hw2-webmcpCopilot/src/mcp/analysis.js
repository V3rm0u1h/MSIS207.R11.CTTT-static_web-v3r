// Pure analysis behind the read-only tools. The human "Copilot" view and the
// WebMCP tools call these same functions (dual interface, one logic).
// Outputs contain ids, enums, numbers and dates only: no free text written
// by users ever reaches the agent through these tools.
import { FPS_TARGET, SYNC_TOLERANCE_MS } from "../lib/telemetry";

const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export function analyzeTelemetry(reels) {
    const clips = reels.map((r) => {
        const frameMs = 1000 / r.fps;
        return {
            reelId: r._id,
            playerTag: r.playerTag,
            stage: r.stage,
            fps: r.fps,
            fpsStable: r.fps >= FPS_TARGET,
            frameMs: round(frameMs),
            verticalRecoilDeg: r.verticalRecoilDeg,
            syncOffsetMs: r.syncOffsetMs,
            syncOffsetFrames: round(r.syncOffsetMs / frameMs),
            desync: Math.abs(r.syncOffsetMs) > SYNC_TOLERANCE_MS
        };
    });
    const n = clips.length;
    return {
        count: n,
        clips,
        summary: n === 0 ? null : {
            fpsStableShare: round(clips.filter((c) => c.fpsStable).length / n),
            meanVerticalRecoilDeg: round(clips.reduce((sum, c) => sum + c.verticalRecoilDeg, 0) / n),
            maxAbsSyncOffsetMs: Math.max(...clips.map((c) => Math.abs(c.syncOffsetMs))),
            desyncCount: clips.filter((c) => c.desync).length
        },
        thresholds: { fpsStableAtLeast: FPS_TARGET, syncToleranceMs: SYNC_TOLERANCE_MS }
    };
}

const dayOf = (iso) => iso.slice(0, 10);
const DAY_MS = 86_400_000;

// Where a clip sits relative to the official notices. Only exactly dated
// entries may be boundaries: the first notice is reported as "17–19 Sep,
// exact date not reported" (it has a dateLabel), so it cannot split clips.
// The ids are the case file's timeline ids (server/src/data/caseTimeline.js).
export function phaseOf(recordedDay, log) {
    const date = (id) => log.find((e) => e.id === id && !e.approximate)?.date;
    const exclusion = date("second-notice");
    const ruling = date("ruling");
    if (exclusion && recordedDay < exclusion) return "before-exclusion";
    if (ruling && recordedDay < ruling) return "after-exclusion";
    return "after-ruling";
}

export function compareTimeline(caseFile, reels, player) {
    const log = caseFile.timeline.map(({ id, date, dateLabel, title, sources }) => ({
        id, date, approximate: typeof dateLabel === "string", title, sources: sources.map((s) => s.url)
    }));
    const exclusion = log.find((e) => e.id === "second-notice")?.date;
    const ruling = caseFile.banDate;

    const clips = reels
        .filter((r) => r.playerTag === player)
        .map((r) => {
            const recordedAt = new Date(r.recordedAt).toISOString();
            const day = dayOf(recordedAt);
            const frameMs = 1000 / r.fps;
            const phase = phaseOf(day, log);
            return {
                reelId: r._id,
                stage: r.stage,
                recordedAt,
                phase,
                daysBeforeRuling: Math.round((Date.parse(`${ruling}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS),
                frameMs: Math.round(frameMs * 100) / 100,
                syncOffsetFrames: Math.round((r.syncOffsetMs / frameMs) * 100) / 100,
                provenanceConflict: phase === "after-exclusion" || phase === "after-ruling"
            };
        });

    const findings = [];
    if (clips.length === 0) findings.push(`No handcam clips on file for ${player}.`);
    for (const c of clips.filter((x) => x.provenanceConflict)) {
        findings.push(`${c.reelId} is dated ${dayOf(c.recordedAt)}, after ${player} was excluded on ${exclusion}; its provenance must be checked before it is cited.`);
    }
    const lowFps = clips.filter((c) => c.frameMs > 1000 / 59);
    if (lowFps.length > 0) findings.push(`${lowFps.map((c) => c.reelId).join(", ")} below 60 fps: frame timing cannot prove sub-frame events.`);

    return { player, ruling: { date: ruling, publisher: caseFile.publisher }, officialLog: log, clips, findings };
}
