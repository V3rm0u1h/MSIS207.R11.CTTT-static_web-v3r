/**
 * Case-study dossiers for the Fair-Play Appeal Tribunal (Himass & TanVuu case
 * study). FICTIONAL coursework data: handles are used as case labels only;
 * none of the incidents, sanctions or rulings describe real events.
 *
 * `playerID` is the URL segment of /dossier/:playerID.
 */

export const CASE_STATUSES = Object.freeze(["UNDER_REVIEW", "HEARING_SCHEDULED", "SLA_CLOSED"]);

export const STATUS_LABELS = Object.freeze({
    UNDER_REVIEW: "Under review",
    HEARING_SCHEDULED: "Hearing scheduled",
    SLA_CLOSED: "Appeal window closed"
});

const PLAYER_ID = /^[a-z0-9-]{1,40}$/;

function assertText(value, name, max = 200) {
    if (typeof value !== "string" || value.trim() === "" || value.length > max) {
        throw new TypeError(`${name} must be a non-empty string (max ${max})`);
    }
    return value;
}

function assertIsoDate(value, name) {
    const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
    if (!Number.isFinite(time)) throw new TypeError(`${name} must be an ISO date string`);
    return value;
}

/** Validates one dossier record (Rule 2) and returns a frozen copy. */
export function assertDossier(record) {
    if (record === null || typeof record !== "object" || Array.isArray(record)) {
        throw new TypeError("A dossier must be a plain object");
    }
    if (typeof record.playerID !== "string" || !PLAYER_ID.test(record.playerID)) {
        throw new TypeError(`Invalid playerID: ${String(record.playerID)}`);
    }
    if (!CASE_STATUSES.includes(record.status)) {
        throw new TypeError(`Unknown case status: ${String(record.status)}`);
    }
    const filedAt = assertIsoDate(record.filedAt, "filedAt");
    const slaDeadline = assertIsoDate(record.slaDeadline, "slaDeadline");
    if (Date.parse(slaDeadline) <= Date.parse(filedAt)) {
        throw new TypeError("slaDeadline must be after filedAt");
    }
    return Object.freeze({
        playerID: record.playerID,
        handle: assertText(record.handle, "handle", 40),
        team: assertText(record.team, "team", 60),
        role: assertText(record.role, "role", 40),
        caseNumber: assertText(record.caseNumber, "caseNumber", 20),
        matchId: assertText(record.matchId, "matchId", 20),
        allegation: assertText(record.allegation, "allegation"),
        sanction: assertText(record.sanction, "sanction"),
        status: record.status,
        filedAt,
        slaDeadline
    });
}

export function assertDossiers(records) {
    if (!Array.isArray(records)) throw new TypeError("dossiers must be an array");
    const ids = new Set();
    return Object.freeze(records.map((record) => {
        const dossier = assertDossier(record);
        if (ids.has(dossier.playerID)) throw new TypeError(`Duplicate playerID: ${dossier.playerID}`);
        ids.add(dossier.playerID);
        return dossier;
    }));
}

export const dossiers = assertDossiers([
    {
        playerID: "himass",
        handle: "Himass",
        team: "Saigon Phantom (case study)",
        role: "IGL / Fragger",
        caseNumber: "FP-2026-041",
        matchId: "PVS-R3-M07",
        allegation: "Automated report: abnormal recoil pattern flagged in round 3 replay.",
        sanction: "Match points withheld pending review",
        status: "UNDER_REVIEW",
        filedAt: "2026-12-12T02:00:00.000Z",
        slaDeadline: "2027-01-11T02:00:00.000Z"
    },
    {
        playerID: "tanvuu",
        handle: "TanVuu",
        team: "Hanoi Vipers (case study)",
        role: "Support / Scout",
        caseNumber: "FP-2026-042",
        matchId: "PVS-R3-M07",
        allegation: "Spectator report: possible teaming signal with a rival squad.",
        sanction: "Provisional 1-match suspension",
        status: "HEARING_SCHEDULED",
        filedAt: "2026-12-15T09:30:00.000Z",
        slaDeadline: "2027-01-14T09:30:00.000Z"
    },
    {
        playerID: "lanhcanh",
        handle: "LanhCanh",
        team: "Da Nang Wave (case study)",
        role: "Sniper",
        caseNumber: "FP-2026-037",
        matchId: "PVS-R2-M11",
        allegation: "Disconnect abuse: repeated reconnects during the final circle.",
        sanction: "Warning on record",
        status: "SLA_CLOSED",
        filedAt: "2026-10-20T08:00:00.000Z",
        slaDeadline: "2026-11-19T08:00:00.000Z"
    }
]);

/**
 * What the sidebar needs: an array whose entries have a valid playerID and
 * handle. Deliberately NOT the full assertDossier: one corrupt record must
 * only break its own dossier page (route errorElement), not the whole layout.
 */
export function assertNavEntries(records) {
    if (!Array.isArray(records)) throw new TypeError("dossiers must be an array");
    for (const record of records) {
        if (typeof record?.playerID !== "string" || !PLAYER_ID.test(record.playerID)) {
            throw new TypeError("Every dossier needs a valid playerID");
        }
        assertText(record.handle, "handle", 40);
    }
    return records;
}

/** Exact, read-only lookup; anything unknown or malformed → undefined. */
export function findDossier(records, playerID) {
    if (typeof playerID !== "string" || !PLAYER_ID.test(playerID)) return undefined;
    return records.find((record) => record.playerID === playerID);
}
