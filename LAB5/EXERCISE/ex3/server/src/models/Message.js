const mongoose = require('mongoose');

// Normalized chat message (replaces the legacy unvalidated { user, msg, time }).
const ROLES = ['member', 'moderator', 'admin'];
const ROOM_ID = /^[a-z0-9-]{1,40}$/;

const messageSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      trim: true,
      match: [ROOM_ID, 'Invalid roomId'],
      index: true,
    },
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
module.exports.ROOM_ID = ROOM_ID;
