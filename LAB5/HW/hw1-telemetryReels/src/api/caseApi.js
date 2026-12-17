// Client for GET /api/v2/case. Rule 2: the payload is checked before render.
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isHttpsUrl = (v) => {
    try {
        return new URL(v).protocol === "https:";
    } catch {
        return false;
    }
};

export function assertCaseFile(body) {
    if (body === null || typeof body !== "object" || !Array.isArray(body.timeline)) {
        throw new TypeError("Unexpected case file response");
    }
    for (const entry of body.timeline) {
        if (!isText(entry?.id) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || !isText(entry.title) || !isText(entry.summary)) {
            throw new TypeError("Malformed timeline entry");
        }
        if (!Array.isArray(entry.sources) || entry.sources.length === 0 || !entry.sources.every((s) => isText(s?.label) && isHttpsUrl(s.url))) {
            throw new TypeError(`Timeline entry ${entry.id} has no valid source`);
        }
    }
    return body;
}

export async function fetchCaseFile({ signal } = {}) {
    const response = await fetch("/api/v2/case", { headers: { Accept: "application/json" }, signal });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return assertCaseFile(await response.json());
}
