// Thin client for the Express 5 Reels API. Responses are type-checked before
// they reach React, so a malformed payload can never become a displayed value.
import { getVoterId } from "../lib/voterId";

const BASE = "/api/v2/reels";

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

export function toReel(doc) {
    if (doc === null || typeof doc !== "object") return null;
    const id = typeof doc.clip_id === "string" ? doc.clip_id : doc._id;
    if (typeof id !== "string" || id === "" || !isCount(doc.endorsements)) return null;
    if (![doc.fps, doc.verticalRecoilDeg, doc.syncOffsetMs].every(isFiniteNumber)) return null;
    return { ...doc, _id: id, clip_id: id, signed: doc.signed === true };
}

async function request(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: { Accept: "application/json", "X-Voter-Id": getVoterId(), ...options.headers }
    });
    let body = null;
    try {
        body = await response.json();
    } catch {
        // Non-JSON body (proxy error page, empty 502...): handled below.
    }
    if (!response.ok) {
        const message = typeof body?.error === "string" ? body.error : `Request failed (${response.status})`;
        const error = new Error(message);
        error.status = response.status;
        error.body = body;
        throw error;
    }
    return body;
}

export async function fetchReels({ player, stage, signal } = {}) {
    const params = new URLSearchParams();
    if (player) params.set("player", player);
    if (stage) params.set("stage", stage);
    const query = params.size > 0 ? `?${params}` : "";
    const body = await request(`${BASE}${query}`, { signal });
    if (!Array.isArray(body)) throw new Error("Unexpected reels response");
    return body.map(toReel).filter(Boolean);
}

// One PATCH per call, never retried automatically. The server is idempotent
// per voter: a repeat answers 409 with the unchanged reel, which is returned
// here as { reel, duplicate: true } rather than treated as a failure.
export async function endorseReel(id, { signal } = {}) {
    try {
        const reel = toReel(await request(`${BASE}/${encodeURIComponent(id)}/endorse`, { method: "PATCH", signal }));
        if (!reel || reel.clip_id !== id) throw new Error("Unexpected endorsement response");
        return { reel, duplicate: false };
    } catch (error) {
        if (error.status === 409) {
            const reel = toReel(error.body?.reel);
            if (reel && reel.clip_id === id) return { reel, duplicate: true };
        }
        throw error;
    }
}
