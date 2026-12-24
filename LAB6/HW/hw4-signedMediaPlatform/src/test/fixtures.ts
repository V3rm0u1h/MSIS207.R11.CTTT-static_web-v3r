import type { Post } from "../feed/types";

let seq = 0;

/** A valid Post; ids are 24-hex like Mongo ObjectIds. */
export function makePost(overrides: Partial<Post> = {}): Post {
    seq += 1;
    const created = new Date(Date.UTC(2026, 8, 23, 10, 0, seq)).toISOString();
    return {
        _id: seq.toString(16).padStart(24, "0"),
        authorUid: "uid-ana",
        authorName: "Ana",
        caption: `Evidence ${seq}`,
        sourceUrl: null,
        mediaUrl: null,
        clientId: null,
        likedBy: [],
        verifiedBy: [],
        rev: 0,
        createdAt: created,
        updatedAt: created,
        ...overrides
    };
}
