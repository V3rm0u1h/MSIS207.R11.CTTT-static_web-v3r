// Client for the token-verified message API. Every call carries a fresh
// Firebase ID token; responses are validated by the caller (toMessage).

const roomUrl = (roomId) => `/api/v2/rooms/${encodeURIComponent(roomId)}/messages`;

async function request(url, token, options = {}) {
    if (!token) {
        const error = new Error("Sign in to continue.");
        error.status = 401;
        throw error;
    }
    const response = await fetch(url, {
        ...options,
        headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...options.headers }
    });
    let body = null;
    try {
        body = await response.json();
    } catch {
        // non-JSON error page
    }
    if (!response.ok) {
        const message =
            response.status === 401
                ? "Your session has expired. Please sign in again."
                : typeof body?.error === "string"
                    ? body.error
                    : `Request failed (${response.status})`;
        const error = new Error(message);
        error.status = response.status;
        throw error;
    }
    return body;
}

export async function fetchMessages(roomId, token, { signal } = {}) {
    const body = await request(`${roomUrl(roomId)}?limit=50`, token, { signal });
    if (!Array.isArray(body)) throw new Error("Unexpected history response");
    return body;
}

// Sent once, never retried automatically (a retry could post twice).
export function postMessage(roomId, text, token) {
    return request(roomUrl(roomId), token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text })
    });
}
