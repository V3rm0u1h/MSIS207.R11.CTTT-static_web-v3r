const mongoose = require('mongoose');

// One line in the community chat. Everything here is untrusted user content:
// it is sanitized on write, rendered as text, and never returned by a WebMCP
// tool.
const chatMessageSchema = new mongoose.Schema(
  {
    author: { type: String, required: true, minlength: 1, maxlength: 40 },
    text: { type: String, required: true, minlength: 1, maxlength: 500 },
    voterHash: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

chatMessageSchema.index({ createdAt: -1 });

module.exports = mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
