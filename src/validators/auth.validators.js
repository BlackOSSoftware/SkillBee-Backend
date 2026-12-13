import { z } from 'zod';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[0-9]/, 'Password must include a number');

export const phoneSchema = z
  .string()
  .trim()
  .min(7)
  .max(20)
  .regex(/^[+]?[\d\s()-]+$/, 'Invalid phone number')
  .optional()
  .nullable();

export const registerSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().toLowerCase(),
  phone: phoneSchema,
  password: passwordSchema,
  profile: z.record(z.any()).optional(),
});

export const verifyEmailSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your email'),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const sendPhoneOtpSchema = z.object({
  phone: z.string().trim().min(10).max(20),
});

export const verifyPhoneOtpSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from WhatsApp'),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: passwordSchema,
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

/**
 * PUT /auth/me — self-service profile update.
 * Only firstName/lastName are editable here; email, phone and all protected
 * account fields are rejected earlier by rejectProtectedProfileFields.
 * removeProfileImage arrives as boolean (JSON) or 'true'/'false' (multipart).
 */
export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80).optional(),
  lastName: z.string().trim().min(1, 'Last name is required').max(80).optional(),
  removeProfileImage: z
    .union([z.boolean(), z.literal('true'), z.literal('false')])
    .optional()
    .transform((value) => value === true || value === 'true'),
});
