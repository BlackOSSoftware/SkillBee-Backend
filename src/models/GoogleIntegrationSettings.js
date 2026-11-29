import mongoose from 'mongoose';

/**
 * Singleton settings + sync state for the Google Business Profile integration.
 * Secrets (OAuth client id/secret/refresh token) stay in env vars — never here.
 */
const googleIntegrationSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    accountId: { type: String, trim: true, maxlength: 200, default: '' },
    locationId: { type: String, trim: true, maxlength: 200, default: '' },
    lastSyncAt: { type: Date, default: null },
    lastSyncStatus: {
      type: String,
      enum: ['never', 'success', 'error', 'not_configured'],
      default: 'never',
    },
    lastSyncError: { type: String, default: null, maxlength: 2000 },
    totalReviewCount: { type: Number, default: 0, min: 0 },
    averageRating: { type: Number, default: null, min: 0, max: 5 },
    lastSyncFetched: { type: Number, default: 0, min: 0 },
    lastSyncInserted: { type: Number, default: 0, min: 0 },
    lastSyncUpdated: { type: Number, default: 0, min: 0 },
    syncHistory: {
      type: [
        {
          _id: false,
          at: { type: Date, required: true },
          status: { type: String, enum: ['success', 'error', 'not_configured'], required: true },
          fetched: { type: Number, default: 0, min: 0 },
          inserted: { type: Number, default: 0, min: 0 },
          updated: { type: Number, default: 0, min: 0 },
          error: { type: String, default: null, maxlength: 2000 },
          triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        },
      ],
      default: [],
    },
    syncedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, versionKey: false }
);

googleIntegrationSettingsSchema.methods.toAdminObject = function toAdminObject(envConfigured) {
  return {
    accountId: this.accountId,
    locationId: this.locationId,
    configured: Boolean(this.accountId && this.locationId && envConfigured),
    envConfigured,
    lastSyncAt: this.lastSyncAt,
    lastSyncStatus: this.lastSyncStatus,
    lastSyncError: this.lastSyncError,
    totalReviewCount: this.totalReviewCount,
    averageRating: this.averageRating,
    lastSyncFetched: this.lastSyncFetched,
    lastSyncInserted: this.lastSyncInserted,
    lastSyncUpdated: this.lastSyncUpdated,
    syncHistory: (this.syncHistory || []).slice(-10).reverse(),
    updatedAt: this.updatedAt,
  };
};

export const GoogleIntegrationSettings = mongoose.model(
  'GoogleIntegrationSettings',
  googleIntegrationSettingsSchema
);
