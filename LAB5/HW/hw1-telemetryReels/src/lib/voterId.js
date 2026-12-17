// Anonymous, per-browser petition identity: a random UUID v4 kept in
// localStorage. The server stores only an HMAC of it (AppealSignature).
const KEY = "hw1.voterId";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let memoryId = null;

export function getVoterId() {
    try {
        const stored = window.localStorage.getItem(KEY);
        if (stored && UUID_V4.test(stored)) return stored;
        const fresh = crypto.randomUUID();
        window.localStorage.setItem(KEY, fresh);
        return fresh;
    } catch {
        // Storage blocked (private mode, policy): one id for this page load.
        memoryId ??= crypto.randomUUID();
        return memoryId;
    }
}
