// Seed data for the EvidenceReel collection.
//
// HONESTY NOTE: no verified handcam POV footage of the Asia Stars 2026
// matches is available to this project. Every reel below uses a CC0 sample
// video from MDN as a stand-in (isDemo: true), and every telemetry number
// (fps, verticalRecoilDeg, syncOffsetMs) is an illustrative sample value, not
// a measurement. Player tags and match days come from the case timeline
// (data/caseTimeline.js), which is sourced. recordedAt values are samples
// too; 'tanvuu-d2-a' is deliberately dated after the 19 Sep exclusion so the
// compareBanTimeline tool has a provenance conflict to report.
const MDN_CC0 = 'https://mdn.github.io/shared-assets/videos';
const DEMO_SOURCE = 'Stand-in media: MDN Web Docs sample video (CC0). Not match footage.';

const reels = [
  { _id: 'himass-d1-a', playerTag: 'Himass', stage: 'asia-stars-day-1', file: 'flower.mp4', fps: 60, verticalRecoilDeg: 2.4, syncOffsetMs: 18, recordedAt: '2026-09-17T09:12:00Z' },
  { _id: 'tanvuu-d1-a', playerTag: 'TanVuu', stage: 'asia-stars-day-1', file: 'friday.mp4', fps: 60, verticalRecoilDeg: 3.1, syncOffsetMs: -22, recordedAt: '2026-09-17T09:12:00Z' },
  { _id: 'himass-d1-b', playerTag: 'Himass', stage: 'asia-stars-day-1', file: 'friday.mp4', fps: 59.94, verticalRecoilDeg: 1.9, syncOffsetMs: 41, recordedAt: '2026-09-17T10:05:00Z' },
  { _id: 'tanvuu-d1-b', playerTag: 'TanVuu', stage: 'asia-stars-day-1', file: 'flower.mp4', fps: 60, verticalRecoilDeg: 2.7, syncOffsetMs: 7, recordedAt: '2026-09-17T10:05:00Z' },
  { _id: 'himass-d2-a', playerTag: 'Himass', stage: 'asia-stars-day-2', file: 'flower.mp4', fps: 60, verticalRecoilDeg: 2.2, syncOffsetMs: -12, recordedAt: '2026-09-18T09:00:00Z' },
  { _id: 'tanvuu-d2-a', playerTag: 'TanVuu', stage: 'asia-stars-day-2', file: 'friday.mp4', fps: 30, verticalRecoilDeg: 3.4, syncOffsetMs: 64, recordedAt: '2026-09-20T09:00:00Z' },
];

const DAY = { 'asia-stars-day-1': 'Day 1', 'asia-stars-day-2': 'Day 2', 'asia-stars-day-3': 'Day 3' };

module.exports = reels.map(({ file, ...reel }, i) => ({
  ...reel,
  title: `${reel.playerTag} POV · ${DAY[reel.stage]} · slot ${i + 1}`,
  description: `Handcam POV slot for ${reel.playerTag} (${DAY[reel.stage]}). Stand-in demo clip with sample telemetry; replace with verified footage before using as evidence.`,
  videoUrl: `${MDN_CC0}/${file}`,
  source: DEMO_SOURCE,
  isDemo: true,
}));
