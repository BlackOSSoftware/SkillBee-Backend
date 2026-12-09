import mongoose from 'mongoose';
import crypto from 'node:crypto';

/**
 * Pending email-verification OTP for registration.
 * The registration payload (incl. bcrypt passwordHash — never plaintext)
 * is stored here until the OTP is verified or the record expires.
 */
const emailVerificationOtpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['REGISTER'],
      default: 'REGISTER',
      index: true,
    },
    otpHash: { type: String, required: true },
    payload: {
      firstName: { type: String, required: true, trim: true, maxlength: 80 },
      lastName: { type: String, required: true, trim: true, maxlength: 80 },
      phone: { type: String, trim: true, maxlength: 20, default: '' },
      passwordHash: { type: String, required: true },
    },
    attempts: { type: Number, default: 0, max: 10 },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

// One active OTP per (email, purpose) — older pending rows are superseded.
emailVerificationOtpSchema.index({ email: 1, purpose: 1, consumedAt: 1 });
// TTL cleanup — expired verifications are removed automatically.
emailVerificationOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

export function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

export const EmailVerificationOtp = mongoose.model(
  'EmailVerificationOtp',
  emailVerificationOtpSchema
);
