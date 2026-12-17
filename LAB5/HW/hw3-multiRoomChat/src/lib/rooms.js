// Client copy of server/src/lib/rooms.js (a test keeps them equal).
export const ROOMS = Object.freeze([
    Object.freeze({ id: "appeal-hub", label: "Community Appeal Hub", purpose: "#JusticeForHimassTanVuu evidence verification" }),
    Object.freeze({ id: "hen-ho", label: "Hẹn Hò Nhưng Không Yêu", purpose: "Tactical room for Khiem & Huong Giang", lang: "vi" })
]);

export const ROOM_IDS = Object.freeze(ROOMS.map((r) => r.id));
export const isRoomId = (value) => typeof value === "string" && ROOM_IDS.includes(value);
