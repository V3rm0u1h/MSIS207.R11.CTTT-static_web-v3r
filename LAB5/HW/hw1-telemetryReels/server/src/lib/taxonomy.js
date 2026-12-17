// Shared vocabularies for the evidence reels. The API, the seed data and the
// tests all read these frozen lists, so a filter value can never drift.

const PLAYER_TAGS = Object.freeze(['Himass', 'TanVuu']);

// PUBG Asia Stars 2026 match days (Inven Global, 19 Sep 2026).
const STAGES = Object.freeze(['asia-stars-day-1', 'asia-stars-day-2', 'asia-stars-day-3']);

const STAGE_LABELS = Object.freeze({
  'asia-stars-day-1': 'Asia Stars 2026 · Day 1',
  'asia-stars-day-2': 'Asia Stars 2026 · Day 2',
  'asia-stars-day-3': 'Asia Stars 2026 · Day 3',
});

const REEL_ID = /^[A-Za-z0-9_-]{1,64}$/;

module.exports = { PLAYER_TAGS, STAGES, STAGE_LABELS, REEL_ID };
