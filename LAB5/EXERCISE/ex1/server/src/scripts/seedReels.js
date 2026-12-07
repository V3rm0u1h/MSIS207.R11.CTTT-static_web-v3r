const Reel = require('../models/Reel');
const demoReels = require('../data/demoReels');

// Idempotent: inserts missing reels and refreshes their metadata, but never
// touches an existing endorsements count.
async function seedReels() {
  const ops = demoReels.map(({ _id, ...fields }) => ({
    updateOne: {
      filter: { _id },
      update: { $set: fields, $setOnInsert: { endorsements: 0 } },
      upsert: true,
    },
  }));
  const result = await Reel.bulkWrite(ops);
  return result.upsertedCount;
}

module.exports = { seedReels };
