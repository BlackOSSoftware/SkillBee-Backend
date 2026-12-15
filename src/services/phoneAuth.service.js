import { env } from '../config/env.js';
import {
  generatePhoneOtp,
  hashPhoneOtp,
  PhoneVerificationOtp,
} from '../models/PhoneVerificationOtp.js';
import { sendWhatsAppOtp } from '../modules/primeclick/primeclick.service.js';
import { AppError } from '../utils/AppError.js';
import { normalizePhone } from '../utils/phone.js';

const OTP_TTL_MS = () => (env.PRIMECLICK_OTP_EXPIRY_MINUTES || 10) * 60 * 1000;
const OTP_MAX_ATTEMPTS = () => env.PRIMECLICK_OTP_MAX_ATTEMPTS || 5;

/**
 * Normalize an Indian mobile number to the 91XXXXXXXXXX form required by
 * WhatsApp providers. Accepts 10-digit, 0-prefixed, +91 and 91-prefixed input.
 */
export function toWhatsAppNumber(input) {
  const normalized = normalizePhone(input);
  if (!normalized) return null;
  let digits = normalized.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('91')) return digits;
  return null;
}

/**
 * Step 1: generate a 6-digit OTP, store it hashed with expiry, and deliver
 * it via Prime Click WhatsApp template. Older pending OTPs for the same
 * number are superseded so only one active code exists.
 */
export async function sendPhoneOtp({ phone }) {
  const waNumber = toWhatsAppNumber(phone);
  if (!waNumber) {
    throw new AppError('Enter a valid 10-digit Indian mobile number', 400, 'PHONE_INVALID');
  }

  const otp = generatePhoneOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS());

  await PhoneVerificationOtp.updateMany(
    { phone: waNumber, purpose: 'PHONE_VERIFY', consumedAt: null },
    { $set: { consumedAt: new Date() } }
  );

  await PhoneVerificationOtp.create({
    phone: waNumber,
    purpose: 'PHONE_VERIFY',
    otpHash: hashPhoneOtp(otp),
    expiresAt,
  });

  // Provider failure must surface as an error — never claim delivery.
  await sendWhatsAppOtp({ to: waNumber, otp });

  return {
    sent: true,
    phone: waNumber,
    expiresInSeconds: Math.floor(OTP_TTL_MS() / 1000),
  };
}

/**
 * Step 2: verify the OTP. Marks the record consumed on success; increments
 * attempts on mismatch; rejects expired/used/over-attempted codes.
 */
export async function verifyPhoneOtp({ phone, otp }) {
  const waNumber = toWhatsAppNumber(phone);
  if (!waNumber) {
    throw new AppError('Enter a valid 10-digit Indian mobile number', 400, 'PHONE_INVALID');
  }

  const record = await PhoneVerificationOtp.findOne({
    phone: waNumber,
    purpose: 'PHONE_VERIFY',
    consumedAt: null,
  }).sort({ createdAt: -1 });

  if (!record || record.expiresAt < new Date()) {
    throw new AppError('Verification code expired — please request a new one', 400, 'OTP_EXPIRED');
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS()) {
    throw new AppError('Too many attempts — please request a new code', 429, 'OTP_TOO_MANY_ATTEMPTS');
  }
  if (record.otpHash !== hashPhoneOtp(String(otp).trim())) {
    record.attempts += 1;
    await record.save();
    throw new AppError('Invalid verification code', 400, 'OTP_INVALID');
  }

  record.consumedAt = new Date();
  await record.save();

  return { verified: true, phone: waNumber };
}
