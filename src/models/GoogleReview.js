import mongoose from 'mongoose';

/**
 * Reviews synced from the official Google Business Profile API.
 * `externalReviewId` (Google reviewId) is unique — upserts prevent duplicates.
 * Reviews deleted on Google are kept with isDeleted=true for audit history.
 */
const googleReviewSchema = new mongoose.Schema(
  {
    externalReviewId: { type: String, required: true, unique: true, index: true },
    authorName: { type: String, required: true, trim: true, maxlength: 200 },
    authorProfileImage: { type: String, default: null, maxlength: 1000 },
    authorProfileUrl: { type: String, default: null, maxlength: 1000 },
    reviewText: { type: String, default: '', maxlength: 8000 },
    rating: { type: Number, required: true, min: 1, max: 5 },
    publishedAt: { type: Date, required: true },
    updatedAtGoogle: { type: Date, default: null },
    googleMapsReviewUrl: { type: String, default: null, maxlength: 1000 },
    sourceAttribution: { type: String, default: 'Google Reviews', maxlength: 200 },
    isDeleted: { type: Boolean, default: false, index: true },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, versionKey: false }
);

googleReviewSchema.index({ isDeleted: 1, publishedAt: -1 });

googleReviewSchema.methods.toPublicObject = function toPublicObject() {
  return {
    id: this._id.toString(),
    source: 'GOOGLE',
    externalReviewId: this.externalReviewId,
    authorName: this.authorName,
    authorProfileImage: this.authorProfileImage,
    authorProfileUrl: this.authorProfileUrl,
    reviewText: this.reviewText,
    rating: this.rating,
    publishedAt: this.publishedAt,
    googleMapsReviewUrl: this.googleMapsReviewUrl,
    sourceAttribution: this.sourceAttribution,
  };
};

googleReviewSchema.methods.toAdminObject = function toAdminObject() {
  return {
    ...this.toPublicObject(),
    isDeleted: this.isDeleted,
    lastSyncedAt: this.lastSyncedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const GoogleReview = mongoose.model('GoogleReview', googleReviewSchema);
