const express = require('express');
const Reel = require('../models/Reel');

const router = express.Router();

// Reel list for the frontend feed, including each reel's authoritative count.
router.get('/api/v2/reels', async (req, res) => {
  const reels = await Reel.find().sort({ _id: 1 });
  res.json(reels);
});

// Atomic endorsement (PRD 03 §4.3). $inc is applied by MongoDB in a single
// document update, so concurrent requests can never overwrite each other;
// there is no read-modify-write in application code.
router.patch(
  '/api/v2/reels/:id/endorse',
  async (req, res, next) => {
    try {
      const updated = await Reel.findByIdAndUpdate(
        req.params.id,
        { $inc: { endorsements: 1 } },
        { new: true, runValidators: true }
      );

      if (!updated) {
        return res.status(404).json({
          error: 'Reel not found'
        });
      }

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
