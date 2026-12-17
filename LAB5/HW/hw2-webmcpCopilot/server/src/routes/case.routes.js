const express = require('express');
const caseTimeline = require('../data/caseTimeline');
const { assertCaseFile } = require('../lib/assertCaseFile');
const { PLAYER_TAGS, STAGES, STAGE_LABELS } = require('../lib/taxonomy');

const router = express.Router();
const CASE_FILE = Object.freeze(assertCaseFile(caseTimeline));
const TAXONOMY = Object.freeze({
  players: PLAYER_TAGS,
  stages: STAGES.map((id) => ({ id, label: STAGE_LABELS[id] })),
});

router.get('/api/v2/case', (req, res) => {
  res.json(CASE_FILE);
});

// Filter vocabularies for the client, so it never hard-codes a stale list.
router.get('/api/v2/taxonomy', (req, res) => {
  res.json(TAXONOMY);
});

module.exports = router;
