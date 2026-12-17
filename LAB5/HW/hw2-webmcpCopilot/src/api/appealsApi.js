import { getVoterId } from "../lib/voterId";

const BASE = "/api/v2/appeals/drafts";

const isDraft = (d) =>
    d !== null && typeof d === "object" && typeof d._id === "string" && typeof d.summary === "string" && d.status === "draft";

async function request(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: { Accept: "application/json", "Content-Type": "application/json", "X-Voter-Id": getVoterId(), ...options.headers }
    });
    let body = null;
    try {
        body = await response.json();
    } catch {
        // handled below
    }
    if (!response.ok) {
        const error = new Error(typeof body?.error === "string" ? body.error : `Request failed (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return body;
}

// Never retried automatically: a retry after a lost response would create a
// second draft (llms.txt: "no automated retries of writes").
export async function postAppealDraft(draft, { signal } = {}) {
    const body = await request(BASE, { method: "POST", body: JSON.stringify(draft), signal });
    if (!isDraft(body)) throw new Error("Unexpected draft response");
    return body;
}

export async function fetchMyDrafts({ signal } = {}) {
    const body = await request(BASE, { signal });
    if (!Array.isArray(body)) throw new Error("Unexpected drafts response");
    return body.filter(isDraft);
}
