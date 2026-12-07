// Thin client for the Express 5 Reels API. Responses are type-checked before
// they reach React, so a malformed payload can never become a displayed count.

const BASE = "/api/v2/reels";

const isCount = (value) => Number.isInteger(value) && value >= 0;

function toReel(doc) {
    if (doc === null || typeof doc !== "object") return null;
    const id = typeof doc.clip_id === "string" ? doc.clip_id : doc._id;
    if (typeof id !== "string" || id === "" || !isCount(doc.endorsements)) return null;
    return { ...doc, clip_id: id };
}

async function request(url, options) {
    const response = await fetch(url, { headers: { Accept: "application/json" }, ...options });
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
        throw error;
    }
    return body;
}

export async function fetchReels({ signal } = {}) {
    const body = await request(BASE, { signal });
    if (!Array.isArray(body)) throw new Error("Unexpected reels response");
    return body.map(toReel).filter(Boolean);
}

// One PATCH per call, never retried automatically: a retry after a lost
// response could double-count on the server.
export async function endorseReel(id, { signal } = {}) {
    const body = await request(`${BASE}/${encodeURIComponent(id)}/endorse`, { method: "PATCH", signal });
    const reel = toReel(body);
    if (!reel || reel.clip_id !== id) throw new Error("Unexpected endorsement response");
    return reel;
}
