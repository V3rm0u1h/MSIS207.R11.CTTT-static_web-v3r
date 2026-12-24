import { Schema, model } from 'mongoose';

// Mongoose 8 Post Schema Definition (Sprint 2 contract).
const PostSchema = new Schema(
  {
    authorUid: { type: String, required: true, index: true },
    username: { type: String, required: true },
    caption: { type: String, required: true },
    mediaUrl: { type: String, required: true },
  },
  { timestamps: true },
);
PostSchema.index({ createdAt: -1 });
export const Post = model('Post', PostSchema);
