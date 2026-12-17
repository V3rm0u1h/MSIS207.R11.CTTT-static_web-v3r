import { getVoterId } from "../lib/voterId";

const isMessage = (m) =>
    m !== null && typeof m === "object" && typeof m._id === "string" && typeof m.author === "string" && typeof m.text === "string";

export async function fetchChat({ signal } = {}) {
    const response = await fetch("/api/v2/chat/messages", { headers: { Accept: "application/json" }, signal });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    const body = await response.json();
    if (!Array.isArray(body)) throw new Error("Unexpected chat response");
    return body.filter(isMessage);
}

export async function postChat(author, text) {
    const response = await fetch("/api/v2/chat/messages", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "X-Voter-Id": getVoterId() },
        body: JSON.stringify({ author, text })
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : `Request failed (${response.status})`);
    return body;
}

/** Parses one SSE payload; anything malformed is dropped (Rule 2). */
export function parseStreamEvent(data) {
    try {
        const message = JSON.parse(data);
        return isMessage(message) ? message : null;
    } catch {
        return null;
    }
}
