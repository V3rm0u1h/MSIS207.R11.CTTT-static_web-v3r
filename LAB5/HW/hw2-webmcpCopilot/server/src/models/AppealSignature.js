const mongoose = require('mongoose');
const { REEL_ID } = require('../lib/taxonomy');

// One petition signature per (reel, voter). The compound unique index is the
// real guard: two concurrent PATCHes from the same voter race to insert, the
// database lets exactly one win and rejects the other with E11000.
const appealSignatureSchema = new mongoose.Schema(
  {
    reelId: { type: String, required: true, match: [REEL_ID, 'Invalid reel id'] },
    voterHash: { type: String, required: true, match: [/^[0-9a-f]{64}$/, 'Invalid voter hash'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

appealSignatureSchema.index({ reelId: 1, voterHash: 1 }, { unique: true, name: 'reelId_voterHash_unique' });

module.exports = mongoose.models.AppealSignature || mongoose.model('AppealSignature', appealSignatureSchema);
