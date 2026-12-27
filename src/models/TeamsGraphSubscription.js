import mongoose from 'mongoose';

const teamsGraphSubscriptionSchema = new mongoose.Schema(
  {
    subscriptionId: { type: String, required: true, unique: true, trim: true },
    resource: { type: String, required: true, trim: true },
    expirationDateTime: { type: Date, required: true, index: true },
    clientState: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['active', 'expired', 'failed'], default: 'active' },
    lastError: { type: String, trim: true, default: null },
  },
  { timestamps: true, versionKey: false }
);

export const TeamsGraphSubscription = mongoose.model('TeamsGraphSubscription', teamsGraphSubscriptionSchema);
