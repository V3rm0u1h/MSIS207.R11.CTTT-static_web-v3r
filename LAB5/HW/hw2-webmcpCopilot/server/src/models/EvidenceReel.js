const mongoose = require('mongoose');
const { PLAYER_TAGS, STAGES, REEL_ID } = require('../lib/taxonomy');

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// Slide 25 contract (title, videoUrl, fps, verticalRecoilDeg, endorsements,
// timestamps, { createdAt: -1, endorsements: -1 } index), extended with the
// HW1 HUD field syncOffsetMs and the filter keys playerTag / stage.
// _id is a readable string so the UI keys and the API share one stable id.
const evidenceReelSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true, trim: true, match: [REEL_ID, 'Invalid reel id'] },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    videoUrl: {
      type: String,
      required: true,
      trim: true,
      validate: { validator: isHttpUrl, message: 'videoUrl must be an http(s) URL' },
    },
    source: { type: String, trim: true, maxlength: 300, default: '' },
    playerTag: { type: String, required: true, enum: PLAYER_TAGS },
    stage: { type: String, required: true, enum: STAGES },
    fps: { type: Number, required: true, default: 60, min: 1, max: 480 },
    verticalRecoilDeg: { type: Number, required: true, min: -90, max: 90 },
    syncOffsetMs: { type: Number, required: true, min: -60000, max: 60000 },
    // When the handcam clip starts (UTC). Compared with the ban timeline.
    recordedAt: { type: Date, required: true },
    isDemo: { type: Boolean, default: true },
    endorsements: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.clip_id = ret._id;
        return ret;
      },
    },
  }
);

evidenceReelSchema.index({ createdAt: -1, endorsements: -1 });
evidenceReelSchema.index({ playerTag: 1, stage: 1 });

module.exports = mongoose.models.EvidenceReel || mongoose.model('EvidenceReel', evidenceReelSchema);
