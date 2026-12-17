/**
 * Async message store behind the contract's `db.getMessagesByForum` /
 * `db.addMessage` (slide 27). In-memory, so the API runs with no database
 * install; the async interface means a MongoDB/Mongoose implementation can
 * replace it without touching the routes. Data resets on restart.
 */

const SEED = Object.freeze({
    himass: [
        { id: "seed-himass-1", author: "Tribunal clerk", text: "Case FP-2026-041 opened. Replay of PVS-R3-M07 round 3 requested from the observer team.", timestamp: "2026-12-12T02:05:00.000Z" }
    ],
    tanvuu: [
        { id: "seed-tanvuu-1", author: "Tribunal clerk", text: "Hearing scheduled. Both squads' voice comms for PVS-R3-M07 have been secured.", timestamp: "2026-12-15T10:00:00.000Z" }
    ]
});

function createStore() {
    /** forum → array of frozen messages, oldest first */
    const forums = new Map();

    function reset() {
        forums.clear();
        for (const [forum, messages] of Object.entries(SEED)) {
            forums.set(forum, messages.map((message) => Object.freeze({ ...message })));
        }
    }
    reset();

    return {
        async getMessagesByForum(forum) {
            return [...(forums.get(forum) ?? [])];
        },
        async addMessage(forum, message) {
            const frozen = Object.freeze({ ...message });
            forums.set(forum, [...(forums.get(forum) ?? []), frozen]);
            return frozen;
        },
        async reset() {
            reset();
        }
    };
}

module.exports = { createStore };
