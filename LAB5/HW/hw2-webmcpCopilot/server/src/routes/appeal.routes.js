const express = require('express');
const { z } = require('zod');
const AppealDraft = require('../models/AppealDraft');
const EvidenceReel = require('../models/EvidenceReel');
const { PLAYER_TAGS, REEL_ID } = require('../lib/taxonomy');
const { hashVoterId } = require('../lib/voter');
const { sanitizeText, hasMarkupOrLink } = require('../lib/sanitize');
const { HttpError } = require('../lib/httpError');
const { writeLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// Server-side copy of the tool's Zod contract. The browser validates first,
// but the API never trusts that: unknown keys are rejected here too.
const DraftBody = z.strictObject({
  player: z.enum(PLAYER_TAGS),
  reelIds: z.array(z.string().regex(REEL_ID)).min(1).max(5)
    .refine((ids) => new Set(ids).size === ids.length, 'reelIds must be unique'),
  requestedRemedy: z.enum(AppealDraft.REMEDIES),
  summary: z.string().min(40).max(1200).refine((s) => !hasMarkupOrLink(s), 'summary must not contain markup or links'),
  origin: z.enum(['agent', 'human']),
});

function requireVoter(req, res, next) {
  req.voterHash = hashVoterId(req.get('X-Voter-Id'));
  next();
}

const toJson = (draft) => {
  const { voterHash, ...rest } = draft.toObject();
  return rest;
};

router.post('/api/v2/appeals/drafts', requireVoter, writeLimiter(), async (req, res) => {
  const raw = req.body ?? {};
  const candidate = typeof raw.summary === 'string' ? { ...raw, summary: sanitizeText(raw.summary, { multiline: true }) } : raw;
  const parsed = DraftBody.safeParse(candidate);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
  }
  const body = parsed.data;

  // Every cited reel must exist and belong to the player the appeal is about.
  const found = await EvidenceReel.find({ _id: { $in: body.reelIds }, playerTag: body.player }, { _id: 1 });
  if (found.length !== body.reelIds.length) {
    throw new HttpError(400, `reelIds must be existing ${body.player} reels`);
  }

  const draft = await AppealDraft.create({ ...body, voterHash: req.voterHash });
  res.status(201).json(toJson(draft));
});

router.get('/api/v2/appeals/drafts', requireVoter, async (req, res) => {
  const drafts = await AppealDraft.find({ voterHash: req.voterHash }).sort({ createdAt: -1 }).limit(20);
  res.json(drafts.map(toJson));
});

module.exports = router;
