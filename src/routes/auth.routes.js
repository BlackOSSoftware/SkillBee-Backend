import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authRateLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  sendPhoneOtpSchema,
  updateProfileSchema,
  verifyEmailSchema,
  verifyPhoneOtpSchema,
} from '../validators/auth.validators.js';
import { profileImageUpload, rejectProtectedProfileFields } from '../middleware/profile.js';
import { handleMediaMulterError } from '../modules/media/middleware/upload.middleware.js';

const router = Router();

router.post('/register', authRateLimiter, validate(registerSchema), authController.register);
router.post('/verify-email', authRateLimiter, validate(verifyEmailSchema), authController.verifyEmail);
router.post('/resend-verification', authRateLimiter, validate(resendVerificationSchema), authController.resendVerification);
router.post('/phone/send-otp', authRateLimiter, validate(sendPhoneOtpSchema), authController.sendPhoneOtp);
router.post('/phone/verify-otp', authRateLimiter, validate(verifyPhoneOtpSchema), authController.verifyPhoneOtp);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/refresh', authRateLimiter, validate(refreshSchema), authController.refresh);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.put(
  '/me',
  authenticate,
  profileImageUpload,
  handleMediaMulterError,
  rejectProtectedProfileFields,
  validate(updateProfileSchema),
  authController.updateMe
);
router.post(
  '/forgot-password',
  authRateLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.post(
  '/reset-password',
  authRateLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword
);

export default router;
