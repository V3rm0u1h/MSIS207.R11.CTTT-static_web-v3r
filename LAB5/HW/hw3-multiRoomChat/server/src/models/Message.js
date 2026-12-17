const mongoose = require('mongoose');
const { ROOM_IDS } = require('../lib/rooms');

// Chat message. roomId is limited to the two HW3 rooms; identity fields are
// filled from the verified Firebase token by the route, never from the body.
const ROLES = ['member', 'moderator', 'admin'];

const messageSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, enum: ROOM_IDS },
    senderUid: { type: String, required: true, trim: true, maxlength: 128 },
    senderName: { type: String, required: true, trim: true, maxlength: 80 },
    role: { type: String, enum: ROLES, default: 'member' },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  },
  { timestamps: true, versionKey: false }
);

// Room history: newest first within a room.
messageSchema.index({ roomId: 1, createdAt: -1 });

const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);

module.exports = Message;
module.exports.ROLES = ROLES;
