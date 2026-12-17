// Page-owned consent queue. Tools ask through requestConsent(); <ConsentHost>
// (React, trusted page UI) shows one dialog at a time and settles the promise.
// An agent can call tools, but it cannot render or click this UI by API.
let queue = [];
let nextId = 0;
const listeners = new Set();

const emit = () => listeners.forEach((listener) => listener());

export function requestConsent(request) {
    if (request === null || typeof request !== "object" || typeof request.title !== "string") {
        return Promise.reject(new TypeError("requestConsent needs { title, ... }"));
    }
    return new Promise((resolve) => {
        queue = [...queue, { ...request, id: ++nextId, resolve }];
        emit();
    });
}

export function settleConsent(id, approved) {
    const entry = queue.find((r) => r.id === id);
    if (!entry) return;
    queue = queue.filter((r) => r.id !== id);
    entry.resolve(approved === true);
    emit();
}

export const subscribeConsent = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
export const getConsentSnapshot = () => queue[0] ?? null;

/** Test helper: cancel everything still pending. */
export function resetConsentQueue() {
    const pending = queue;
    queue = [];
    pending.forEach((r) => r.resolve(false));
    emit();
}
