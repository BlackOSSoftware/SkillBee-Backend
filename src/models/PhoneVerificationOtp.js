import mongoose from 'mongoose';
import crypto from 'node:crypto';

/**
 * Pending WhatsApp (phone) verification OTP.
 * Mirrors EmailVerificationOtp — same hashing, expiry and attempt rules —
 * but keyed by mobile number for Prime Click WhatsApp delivery.
 */
const phoneVerificationOtpSchema = new mongoose.Schema(
  {
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['PHONE_VERIFY'],
      default: 'PHONE_VERIFY',
      index: true,
    },
    otpHash: { type: String, required: true },
    attempts: { type: Number, default: 0, max: 10 },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

// One active OTP per (phone, purpose) — older pending rows are superseded.
phoneVerificationOtpSchema.index({ phone: 1, purpose: 1, consumedAt: 1 });
// TTL cleanup — expired verifications are removed automatically.
phoneVerificationOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function hashPhoneOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

export function generatePhoneOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

export const PhoneVerificationOtp = mongoose.model(
  'PhoneVerificationOtp',
  phoneVerificationOtpSchema
);
