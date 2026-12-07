// Chat rooms shared by the UI and the WebMCP tools.
export const ROOMS = Object.freeze([
    { id: "general", label: "General" },
    { id: "handcam", label: "Handcam telemetry" },
    { id: "petition", label: "Petition" }
]);

export const ROOM_IDS = Object.freeze(ROOMS.map((room) => room.id));
