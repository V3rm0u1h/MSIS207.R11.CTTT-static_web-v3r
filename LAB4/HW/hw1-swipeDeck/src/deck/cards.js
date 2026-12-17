/**
 * Deck data + type guards (Project Rule 2).
 *
 * Each card is one situationship. It carries the two raw effort counts from
 * the LAB3 analyzer: how many times "em" tried and how many times the rival
 * did. Everything else (impact, red flag, score) is derived, never stored.
 */

export const DIRECTIONS = Object.freeze(["LEFT", "RIGHT"]);

/** Human labels: LEFT releases the situationship, RIGHT keeps trying. */
export const DIRECTION_LABELS = Object.freeze({
    LEFT: "Dừng lại",
    RIGHT: "Cố thêm"
});

const ID_PATTERN = /^[a-z0-9-]{1,40}$/;

function assertText(value, name, max) {
    if (typeof value !== "string" || value.trim() === "" || value.length > max) {
        throw new TypeError(`${name} must be a non-empty string of at most ${max} characters`);
    }
    return value;
}

function assertCount(value, name) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 10_000) {
        throw new TypeError(`${name} must be an integer between 0 and 10000`);
    }
    return value;
}

export function assertDirection(direction) {
    if (typeof direction !== "string" || !DIRECTIONS.includes(direction)) {
        throw new TypeError(`Unknown swipe direction: ${String(direction)}`);
    }
    return direction;
}

/** Validates one card and returns a frozen copy holding only known fields. */
export function assertCard(card) {
    if (card === null || typeof card !== "object" || Array.isArray(card)) {
        throw new TypeError("A card must be a plain object");
    }
    if (typeof card.id !== "string" || !ID_PATTERN.test(card.id)) {
        throw new TypeError(`Invalid card id: ${String(card.id)}`);
    }
    return Object.freeze({
        id: card.id,
        name: assertText(card.name, "card.name", 60),
        tagline: assertText(card.tagline, "card.tagline", 160),
        myTries: assertCount(card.myTries, "card.myTries"),
        rivalTries: assertCount(card.rivalTries, "card.rivalTries")
    });
}

/** Validates a whole deck: every card valid, ids unique. */
export function assertDeck(cards) {
    if (!Array.isArray(cards)) {
        throw new TypeError("A deck must be an array of cards");
    }
    const seen = new Set();
    const deck = cards.map((card) => {
        const valid = assertCard(card);
        if (seen.has(valid.id)) throw new TypeError(`Duplicate card id: ${valid.id}`);
        seen.add(valid.id);
        return valid;
    });
    return Object.freeze(deck);
}

/**
 * Bundled deck: used when the API is unreachable (offline mode) and as the
 * seed the server loads into MongoDB, so both sides share one source.
 */
export const DEFAULT_CARDS = assertDeck([
    { id: "crush-cafe", name: "Anh crush quán cà phê", tagline: "Seen tin nhắn lúc 2 giờ sáng, trả lời lúc 5 giờ chiều.", myTries: 100, rivalTries: 1 },
    { id: "ban-cung-lop", name: "Bạn cùng lớp MSIS207", tagline: "Chia đôi deadline, chia đôi cả trà sữa.", myTries: 30, rivalTries: 0 },
    { id: "nguoi-yeu-cu", name: "Người yêu cũ quay lại", tagline: "\"Mình làm bạn nhé\" — lần thứ ba trong năm.", myTries: 250, rivalTries: 6 },
    { id: "dong-nghiep", name: "Đồng nghiệp team backend", tagline: "Review code cho em trước cả task của sếp.", myTries: 20, rivalTries: 0 },
    { id: "hen-ho-khong-yeu", name: "Hẹn hò nhưng không yêu", tagline: "Đi chơi đủ cả, chỉ thiếu một danh phận.", myTries: 500, rivalTries: 2 },
    { id: "ban-than", name: "Bạn thân mười năm", tagline: "Luôn nghe máy, kể cả khi pin còn 1%.", myTries: 60, rivalTries: 0 },
    { id: "match-app", name: "Match trên app hẹn hò", tagline: "Bio ghi 'không tìm gì nghiêm túc'.", myTries: 40, rivalTries: 3 },
    { id: "nguoi-la-tot-bung", name: "Người lạ tốt bụng", tagline: "Trả lại ví rơi, không xin gì thêm.", myTries: 5, rivalTries: 0 }
]);
