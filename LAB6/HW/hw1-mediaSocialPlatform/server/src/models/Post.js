import mongoose from "mongoose";

const postSchema = new mongoose.Schema(
    {
        authorUid: { type: String, required: true },
        authorName: { type: String, required: true, trim: true, maxlength: 80 },
        caption: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
        sourceUrl: { type: String, trim: true, maxlength: 500 },
        // Cloudinary public_id (server-issued) and its delivery URL.
        mediaPublicId: { type: String },
        mediaUrl: { type: String },
        // Idempotency key chosen by the submitting client (optimistic UI).
        clientId: { type: String },
        likedBy: { type: [String], default: [] },
        verifiedBy: { type: [String], default: [] },
        // Monotonic revision, bumped by every reaction toggle; clients keep the
        // highest rev, so two updates in the same millisecond still order.
        rev: { type: Number, default: 0, min: 0 }
    },
    { timestamps: true, versionKey: false }
);

// Compound indexes matching the two feed queries exactly (slide 1.2):
//   global feed:  find().sort({ createdAt: -1, _id: -1 })
//   author feed:  find({ authorUid }).sort({ createdAt: -1, _id: -1 })
postSchema.index({ createdAt: -1, _id: -1 });
postSchema.index({ authorUid: 1, createdAt: -1, _id: -1 });
// One post per (author, clientId): the database, not a read-then-write check,
// stops a double submit from creating two posts.
postSchema.index({ authorUid: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: "string" } } });

export const Post = mongoose.models.Post ?? mongoose.model("Post", postSchema);

/** Public JSON shape shared by REST responses and Pusher deltas. */
export function toPostDTO(doc) {
    return {
        _id: String(doc._id),
        authorUid: doc.authorUid,
        authorName: doc.authorName,
        caption: doc.caption,
        sourceUrl: doc.sourceUrl ?? null,
        mediaUrl: doc.mediaUrl ?? null,
        clientId: doc.clientId ?? null,
        likedBy: [...doc.likedBy],
        verifiedBy: [...doc.verifiedBy],
        rev: doc.rev ?? 0,
        createdAt: new Date(doc.createdAt).toISOString(),
        updatedAt: new Date(doc.updatedAt).toISOString()
    };
}
