/**
 * Thin fetch client for the Express API (server/). Every response body is
 * type-checked before it reaches React (Rule 2): a server or proxy returning
 * something unexpected becomes an ApiError, never a half-valid render.
 */
import { assertDeck, assertDirection } from "../deck/cards.js";

export class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.name = "ApiError";
        this.status = status;
    }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertSessionId(sessionId) {
    if (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)) {
        throw new TypeError("sessionId must be a UUID");
    }
    return sessionId;
}

async function request(path, { method = "GET", body, signal } = {}) {
    const response = await fetch(path, {
        method,
        signal,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (response.status === 204) return null;
    let data = null;
    try {
        data = await response.json();
    } catch {
        // Not JSON (e.g. the dev proxy's HTML error page): handled below.
    }
    if (!response.ok) {
        const message = typeof data?.error === "string" ? data.error : `HTTP ${response.status}`;
        throw new ApiError(response.status, message);
    }
    if (data === null) throw new ApiError(response.status, "Expected a JSON response");
    return data;
}

const sessionPath = (sessionId) => `/api/sessions/${assertSessionId(sessionId)}`;

/** GET /api/cards → validated, frozen deck. */
export async function fetchCards(signal) {
    return assertDeck(await request("/api/cards", { signal }));
}

/** GET swipes → [{ seq, cardId, direction }] bottom → top, checked. */
export async function fetchSwipes(sessionId, signal) {
    const data = await request(`${sessionPath(sessionId)}/swipes`, { signal });
    if (!Array.isArray(data?.swipes)) throw new ApiError(200, "Malformed swipes response");
    return data.swipes.map((swipe, index) => {
        if (swipe?.seq !== index + 1 || typeof swipe.cardId !== "string") {
            throw new ApiError(200, "Malformed swipe entry");
        }
        return { seq: swipe.seq, cardId: swipe.cardId, direction: assertDirection(swipe.direction) };
    });
}

export function postSwipe(sessionId, { seq, card, direction }) {
    return request(`${sessionPath(sessionId)}/swipes`, {
        method: "POST",
        body: { seq, cardId: card.id, direction }
    });
}

export function deleteSwipe(sessionId, seq) {
    if (!Number.isInteger(seq) || seq < 1) throw new TypeError("seq must be a positive integer");
    return request(`${sessionPath(sessionId)}/swipes/${seq}`, { method: "DELETE" });
}

export function deleteSession(sessionId) {
    return request(sessionPath(sessionId), { method: "DELETE" });
}

/* ---- session id (one per browser, kept in localStorage) ---- */

export const SESSION_KEY = "henho-swipe-deck.sessionId";

export function loadOrCreateSessionId(storage = globalThis.localStorage) {
    try {
        const saved = storage?.getItem(SESSION_KEY);
        if (typeof saved === "string" && UUID_PATTERN.test(saved)) return saved;
        const fresh = crypto.randomUUID();
        storage?.setItem(SESSION_KEY, fresh);
        return fresh;
    } catch {
        // Storage blocked (privacy mode): a per-tab session still works.
        return crypto.randomUUID();
    }
}

export function replaceSessionId(storage = globalThis.localStorage) {
    const fresh = crypto.randomUUID();
    try {
        storage?.setItem(SESSION_KEY, fresh);
    } catch {
        // ignore: see loadOrCreateSessionId
    }
    return fresh;
}
