// The two rooms of HW3. The API, the change stream filter and the client all
// read this list, so a message can only ever exist in, and be broadcast to,
// one of these rooms.
const ROOMS = Object.freeze([
  Object.freeze({
    id: 'appeal-hub',
    label: 'Community Appeal Hub',
    purpose: '#JusticeForHimassTanVuu evidence verification',
  }),
  Object.freeze({
    id: 'hen-ho',
    label: 'Hẹn Hò Nhưng Không Yêu',
    purpose: 'Tactical room for Khiem & Huong Giang',
  }),
]);

const ROOM_IDS = Object.freeze(ROOMS.map((room) => room.id));
const isRoomId = (value) => typeof value === 'string' && ROOM_IDS.includes(value);

module.exports = { ROOMS, ROOM_IDS, isRoomId };
