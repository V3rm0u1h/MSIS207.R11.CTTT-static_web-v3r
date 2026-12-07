const mongoose = require('mongoose');

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// _id is the frontend's clip_id string, so the UI and the API share one key.
const reelSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
      trim: true,
      match: [/^[A-Za-z0-9_-]{1,64}$/, 'Invalid reel id'],
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    source: { type: String, trim: true, maxlength: 200, default: '' },
    recorded_at: { type: String, trim: true, default: '' },
    media_url: {
      type: String,
      trim: true,
      validate: { validator: isHttpUrl, message: 'media_url must be an http(s) URL' },
    },
    is_demo: { type: Boolean, default: false },

    // Validated numeric counter (PRD 03 §4.2).
    endorsements: {
      type: Number,
      default: 0,
      min: 0,
    },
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

module.exports = mongoose.models.Reel || mongoose.model('Reel', reelSchema);
