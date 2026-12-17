const mongoose = require('mongoose');
const { PLAYER_TAGS, REEL_ID } = require('../lib/taxonomy');

const REMEDIES = Object.freeze(['proportionality-review', 'evidence-review', 'reinstatement-hearing']);

// A community appeal draft. Drafts are never published automatically: they
// stay 'draft' until a human acts on them outside the agent flow.
const appealDraftSchema = new mongoose.Schema(
  {
    player: { type: String, required: true, enum: PLAYER_TAGS },
    reelIds: {
      type: [{ type: String, match: REEL_ID }],
      validate: { validator: (ids) => ids.length >= 1 && ids.length <= 5, message: 'reelIds must hold 1-5 ids' },
    },
    requestedRemedy: { type: String, required: true, enum: REMEDIES },
    summary: { type: String, required: true, minlength: 40, maxlength: 1200 },
    origin: { type: String, required: true, enum: ['agent', 'human'] },
    status: { type: String, enum: ['draft'], default: 'draft' },
    voterHash: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  },
  { timestamps: true, versionKey: false }
);

appealDraftSchema.index({ voterHash: 1, createdAt: -1 });

module.exports = mongoose.models.AppealDraft || mongoose.model('AppealDraft', appealDraftSchema);
module.exports.REMEDIES = REMEDIES;
