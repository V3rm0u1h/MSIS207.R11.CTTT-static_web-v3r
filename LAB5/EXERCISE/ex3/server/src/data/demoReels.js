// Seed data for the Reel collection: the same CC0 demo clips the frontend
// shows (same ids), clearly labelled as non-evidence.
const MDN_CC0 = 'https://mdn.github.io/shared-assets/videos';
const clips = [
  { file: 'flower.mp4', name: 'Flower' },
  { file: 'friday.mp4', name: 'Friday' },
  { file: 'flower.mp4', name: 'Flower' },
  { file: 'friday.mp4', name: 'Friday' },
];

module.exports = clips.map(({ file, name }, i) => ({
  _id: `demo-${i + 1}`,
  title: `Demo clip (CC0) · ${name}`,
  description: `Public-domain sample video ${i + 1} of ${clips.length}, used to test the Reels viewport. Not evidence.`,
  source: 'MDN Web Docs sample media, CC0',
  media_url: `${MDN_CC0}/${file}`,
  is_demo: true,
}));
