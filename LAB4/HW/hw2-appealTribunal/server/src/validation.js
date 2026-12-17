/** Request type guards (Project Rule 2, server side). */

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const FORUM = /^[a-z0-9-]{1,40}$/;
const MAX_AUTHOR = 40;
const MAX_TEXT = 2000;

function parseForum(raw) {
    if (typeof raw !== "string" || !FORUM.test(raw)) {
        throw new HttpError(400, "Invalid forum id");
    }
    return raw;
}

/**
 * The slide's check is `if (!req.body.text || !req.body.author) → 400`. This
 * keeps that 400 and tightens it: both must be non-blank STRINGS (an object
 * or a number is truthy and would pass the original check), with length
 * limits; only these two fields are kept.
 */
function parseMessageBody(body) {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        throw new HttpError(400, "Missing required fields");
    }
    const { text, author } = body;
    if (typeof text !== "string" || typeof author !== "string" || !text.trim() || !author.trim()) {
        throw new HttpError(400, "Missing required fields");
    }
    if (author.trim().length > MAX_AUTHOR || text.trim().length > MAX_TEXT) {
        throw new HttpError(400, "Field too long");
    }
    return { text: text.trim(), author: author.trim() };
}

module.exports = { HttpError, parseForum, parseMessageBody, MAX_TEXT };
