const express = require('express');
const EvidenceReel = require('../models/EvidenceReel');
const AppealSignature = require('../models/AppealSignature');
const { PLAYER_TAGS, STAGES, REEL_ID } = require('../lib/taxonomy');
const { HttpError } = require('../lib/httpError');
const { hashVoterId, optionalVoterHash } = require('../lib/voter');

const router = express.Router();

// ?player=Himass&stage=asia-stars-day-1. Unknown values are rejected rather
// than ignored, so a typo never silently returns the unfiltered list.
function parseReelFilter(query) {
  const filter = {};
  const { player, stage } = query;
  if (player !== undefined) {
    if (typeof player !== 'string' || !PLAYER_TAGS.includes(player)) throw new HttpError(400, 'Unknown player tag');
    filter.playerTag = player;
  }
  if (stage !== undefined) {
    if (typeof stage !== 'string' || !STAGES.includes(stage)) throw new HttpError(400, 'Unknown tournament stage');
    filter.stage = stage;
  }
  return filter;
}

function assertReelId(id) {
  if (!REEL_ID.test(id)) throw new HttpError(400, 'Invalid reel id');
  return id;
}

// Reel list with each reel's authoritative count. With an X-Voter-Id header,
// each reel also says whether this voter has already signed it.
router.get('/api/v2/reels', async (req, res) => {
  const filter = parseReelFilter(req.query);
  const voterHash = optionalVoterHash(req);
  const reels = await EvidenceReel.find(filter).sort({ _id: 1 });

  let signedIds = new Set();
  if (voterHash && reels.length > 0) {
    const signatures = await AppealSignature.find(
      { voterHash, reelId: { $in: reels.map((r) => r._id) } },
      { reelId: 1, _id: 0 }
    );
    signedIds = new Set(signatures.map((s) => s.reelId));
  }

  res.json(reels.map((reel) => ({ ...reel.toJSON(), signed: signedIds.has(reel._id) })));
});

// Idempotent petition endorsement. Express 5 forwards any rejection to the
// error middleware, so there is no try/catch around the happy path.
//   1. the signature insert is the idempotency gate (unique {reelId, voterHash});
//   2. only the winner of that insert runs the atomic $inc;
//   3. a duplicate (E11000) answers 409 with the unchanged reel.
router.patch('/api/v2/reels/:id/endorse', async (req, res) => {
  const reelId = assertReelId(req.params.id);
  const voterHash = hashVoterId(req.get('X-Voter-Id'));

  if (!(await EvidenceReel.exists({ _id: reelId }))) {
    return res.status(404).json({ error: 'Reel not found' });
  }

  try {
    await AppealSignature.create({ reelId, voterHash });
  } catch (err) {
    if (err?.code === 11000) {
      const reel = await EvidenceReel.findById(reelId);
      return res.status(409).json({
        error: 'Already endorsed',
        code: 'DUPLICATE_SIGNATURE',
        reel: reel ? { ...reel.toJSON(), signed: true } : null,
      });
    }
    throw err;
  }

  let updated;
  try {
    updated = await EvidenceReel.findByIdAndUpdate(
      reelId,
      { $inc: { endorsements: 1 } },
      { new: true, runValidators: true }
    );
  } catch (err) {
    // Compensate: a signature must never exist without its increment.
    await AppealSignature.deleteOne({ reelId, voterHash });
    throw err;
  }
  if (!updated) {
    await AppealSignature.deleteOne({ reelId, voterHash });
    return res.status(404).json({ error: 'Reel not found' });
  }

  res.status(200).json({ ...updated.toJSON(), signed: true });
});

module.exports = router;
