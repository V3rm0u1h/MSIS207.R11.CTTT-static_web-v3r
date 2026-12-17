/**
 * Request type guards (Project Rule 2, server side). Every value from the
 * network is checked here before it reaches Mongoose; a failed check throws
 * an HttpError that the error middleware turns into a JSON 400.
 */
import { DIRECTIONS } from "../../src/deck/cards.js";

export class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARD_ID_PATTERN = /^[a-z0-9-]{1,40}$/;

/** Session ids are client-generated crypto.randomUUID() values. */
export function parseSessionId(raw) {
    if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) {
        throw new HttpError(400, "sessionId must be a UUID");
    }
    return raw.toLowerCase();
}

/** Positive integer from a URL segment ("3" → 3); "3.5", "03x", "-1" → 400. */
export function parseSeqParam(raw) {
    if (typeof raw !== "string" || !/^[1-9][0-9]{0,4}$/.test(raw)) {
        throw new HttpError(400, "seq must be a positive integer");
    }
    return Number(raw);
}

/**
 * Body of POST /swipes: exactly { seq, cardId, direction }. Unknown keys are
 * rejected rather than ignored so a client bug cannot smuggle fields (e.g.
 * sessionId or _id) into the document.
 */
export function parseSwipeBody(body) {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        throw new HttpError(400, "Body must be a JSON object");
    }
    const allowed = ["seq", "cardId", "direction"];
    const extra = Object.keys(body).filter((key) => !allowed.includes(key));
    if (extra.length > 0) {
        throw new HttpError(400, `Unknown field(s): ${extra.join(", ")}`);
    }
    const { seq, cardId, direction } = body;
    if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1 || seq > 99_999) {
        throw new HttpError(400, "seq must be a positive integer");
    }
    if (typeof cardId !== "string" || !CARD_ID_PATTERN.test(cardId)) {
        throw new HttpError(400, "cardId is invalid");
    }
    if (typeof direction !== "string" || !DIRECTIONS.includes(direction)) {
        throw new HttpError(400, `direction must be one of ${DIRECTIONS.join(", ")}`);
    }
    return { seq, cardId, direction };
}
