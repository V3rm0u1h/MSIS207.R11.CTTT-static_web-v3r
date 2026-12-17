import { useEffect, useState } from "react";

/**
 * Sprint 3 contract (slide 26): forum messages with AbortController cleanup,
 * a signal.aborted guard in try / catch / finally, and a POST helper that
 * triggers a refetch.
 *
 * The URL is the server's real route, /api/messages/:forum (slide 27). The
 * slide-26 sample fetches /api/forums/:id/messages, which slide 27's server
 * does not serve (see AI_AUDIT_FAILURE2.md, specification notes).
 *
 * Every response is type-checked before it reaches state (Rule 2).
 */

const FORUM = /^[a-z0-9-]{1,40}$/;

export class ForumError extends Error {
    constructor(status, message) {
        super(message);
        this.name = "ForumError";
        this.status = status;
    }
}

function assertMessages(value) {
    if (!Array.isArray(value)) throw new ForumError(200, "Malformed messages response");
    return value.map((m) => {
        const valid = m !== null && typeof m === "object"
            && typeof m.id === "string" && typeof m.author === "string"
            && typeof m.text === "string" && Number.isFinite(Date.parse(m.timestamp));
        if (!valid) throw new ForumError(200, "Malformed message");
        return Object.freeze({ id: m.id, author: m.author, text: m.text, timestamp: m.timestamp });
    });
}

async function readError(res) {
    try {
        const body = await res.json();
        if (typeof body?.error === "string") return body.error;
    } catch {
        // not JSON (e.g. the dev proxy's HTML page when the API is down)
    }
    return `HTTP ${res.status}`;
}

export const useForumMessages = (forumId) => {
    if (typeof forumId !== "string" || !FORUM.test(forumId)) {
        throw new TypeError(`useForumMessages: invalid forumId ${JSON.stringify(forumId)}`);
    }
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    // Bumped by postMessage / refetch to run the effect again.
    const [version, setVersion] = useState(0);

    useEffect(() => {
        const controller = new AbortController(); // AbortController instantiation inside useEffect
        const fetchMessages = async () => {
            setLoading(true);
            try {
                const res = await fetch(`/api/messages/${forumId}`, { signal: controller.signal });
                if (!res.ok) throw new ForumError(res.status, await readError(res));
                const result = assertMessages(await res.json());
                if (!controller.signal.aborted) {
                    setData(result);
                    setError(null);
                }
            } catch (err) {
                // An abort is our own cleanup, not a failure.
                if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
            } finally {
                if (!controller.signal.aborted) setLoading(false); // signal.aborted guard logic
            }
        };
        fetchMessages();
        return () => controller.abort(); // Cleanup function returning abort call
    }, [forumId, version]);

    /** POST helper → triggers a refetch. Rejects with a ForumError on failure. */
    const postMessage = async (payload) => {
        if (payload === null || typeof payload !== "object"
            || typeof payload.author !== "string" || typeof payload.text !== "string") {
            throw new TypeError("postMessage needs { author, text } strings");
        }
        const res = await fetch(`/api/messages/${forumId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ author: payload.author, text: payload.text })
        });
        if (!res.ok) throw new ForumError(res.status, await readError(res));
        const [created] = assertMessages([await res.json()]);
        setVersion((v) => v + 1);
        return created;
    };

    const refetch = () => setVersion((v) => v + 1);

    return { data, loading, error, postMessage, refetch };
};

export default useForumMessages;
