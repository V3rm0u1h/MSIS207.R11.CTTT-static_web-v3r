const EvidenceReel = require('../models/EvidenceReel');
const evidenceReels = require('../data/evidenceReels');

// Idempotent: inserts missing reels and refreshes their metadata, but never
// touches an existing endorsements count.
async function seedReels() {
  const ops = evidenceReels.map(({ _id, ...fields }) => ({
    updateOne: {
      filter: { _id },
      update: { $set: fields, $setOnInsert: { endorsements: 0 } },
      upsert: true,
    },
  }));
  const result = await EvidenceReel.bulkWrite(ops);
  return result.upsertedCount;
}

module.exports = { seedReels };
