// Evidence archive dataset. Shape per clip:
// { clip_id, title, description, source?, recorded_at?, media_url? }
// Intentionally empty: verified evidence only, never placeholders.
// Reels are served by the API (GET /api/v2/reels), which owns the reel data
// and the authoritative endorsement counts.
export const EVIDENCE_CLIPS = [];
