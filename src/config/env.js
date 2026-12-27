import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

// Local testing overrides must win over backend/.env, including MONGODB_URI.
if (process.env.SKILLBEE_ENV_FILE) {
  dotenv.config({ path: process.env.SKILLBEE_ENV_FILE, override: true });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_PREFIX: z.string().default('/api/v1'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:3001')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /**
   * SameSite cookie attribute. Use 'none' when the frontend is on a different
   * site than the API (e.g. Vercel frontend + separate API host) — requires
   * COOKIE_SECURE=true / HTTPS.
   */
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  PASSWORD_RESET_EXPIRES_MINUTES: z.coerce.number().int().positive().default(30),

  UPLOAD_ROOT: z.string().default('./uploads'),
  TEMP_UPLOAD_ROOT: z.string().optional().default(''),
  MAX_VIDEO_SIZE_MB: z.coerce.number().positive().default(2048),
  VIDEO_MAX_SIZE_MB: z.coerce.number().positive().optional(),
  MAX_DOCUMENT_SIZE_MB: z.coerce.number().positive().default(50),
  DOCUMENT_MAX_SIZE_MB: z.coerce.number().positive().optional(),
  IMAGE_MAX_SIZE_MB: z.coerce.number().positive().default(10),
  MAX_STORAGE_USAGE_PERCENT: z.coerce.number().min(1).max(100).default(85),
  UPLOAD_SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  STORAGE_STATS_CACHE_SECONDS: z.coerce.number().int().positive().default(60),
  ALLOW_PUBLISH_WITHOUT_LESSONS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /** When true, students must have courseCompletionStatus=completed to review */
  REVIEW_REQUIRE_COURSE_COMPLETION: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  VIDEO_HLS_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  PLAYBACK_TOKEN_SECRET: z.string().min(32).optional(),
  PLAYBACK_TOKEN_EXPIRES_IN: z.string().default('10m'),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_UPLOAD_FOLDER: z.string().default('skillbee'),

  // Google Business Profile reviews (optional — integration disabled when unset)
  GOOGLE_REVIEWS_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v === 'true' || v === '1'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REFRESH_TOKEN: z.string().optional().default(''),
  GOOGLE_BUSINESS_ACCOUNT_ID: z.string().optional().default(''),
  GOOGLE_BUSINESS_LOCATION_ID: z.string().optional().default(''),

  // Prime Click WhatsApp OTP (optional — WhatsApp OTP disabled when token unset)
  PRIMECLICK_BASE_URL: z.string().optional().default('https://msg.primeclick.in'),
  PRIMECLICK_API_TOKEN: z.string().optional().default(''),
  PRIMECLICK_API_VERSION: z.string().optional().default('v1.0'),
  /** phoneNumberId of the registered WhatsApp sender — resolved via Get Channels when empty */
  PRIMECLICK_PHONE_NUMBER_ID: z.string().optional().default(''),
  PRIMECLICK_OTP_TEMPLATE_NAME: z.string().optional().default('otp_authentications'),
  PRIMECLICK_OTP_TEMPLATE_ID: z.string().optional().default(''),
  PRIMECLICK_WABA_ID: z.string().optional().default(''),
  PRIMECLICK_OTP_EXPIRY_MINUTES: z.coerce.number().int().positive().default(10),
  PRIMECLICK_OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  PRIMECLICK_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),

  // Redis cache (optional — APIs work when disabled/unavailable). Opt-in via REDIS_ENABLED=true
  REDIS_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  REDIS_HOST: z.string().default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_DB: z.coerce.number().int().min(0).default(0),
  REDIS_KEY_PREFIX: z.string().default('skillbee:'),
  REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),

  // Certificates
  PUBLIC_API_BASE_URL: z.string().optional().default(''),
  CERTIFICATE_NUMBER_PREFIX: z.string().default('SKB'),
  CERTIFICATE_VERIFY_PATH: z.string().default('/certificates/verify'),

  // Commerce / dual payment gateways
  PAYMENT_CURRENCY: z.string().default('INR'),
  PAYMENT_DEFAULT_GATEWAY: z.enum(['razorpay', 'paypal']).optional().default('razorpay'),
  ORDER_NUMBER_PREFIX: z.string().default('SKB-ORD'),
  INVOICE_NUMBER_PREFIX: z.string().default('SKB-INV'),
  FRONTEND_BASE_URL: z.string().optional().default('http://localhost:3000'),
  /** Public website origin used for canonical URLs, sitemap, robots (defaults to FRONTEND_BASE_URL) */
  PUBLIC_SITE_URL: z.string().optional().default(''),
  BACKEND_PUBLIC_URL: z.string().optional().default(''),
  COURSE_PUBLIC_PATH_PREFIX: z.string().optional().default('/courses'),
  /** 32+ byte secret for AES-256-GCM encryption of gateway secrets (hex or utf8) */
  PAYMENT_SECRET_ENCRYPTION_KEY: z.string().optional().default(''),

  RAZORPAY_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  RAZORPAY_MODE: z.enum(['test', 'live']).optional().default('test'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  PAYPAL_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  PAYPAL_MODE: z.enum(['sandbox', 'live']).optional().default('sandbox'),
  PAYPAL_CLIENT_ID: z.string().optional().default(''),
  PAYPAL_CLIENT_SECRET: z.string().optional().default(''),
  PAYPAL_WEBHOOK_ID: z.string().optional().default(''),
  PAYPAL_CURRENCY: z.string().optional().default('USD'),
  /**
   * Trusted FX: major units of PAYPAL_CURRENCY per 1 unit of PAYMENT_CURRENCY (e.g. INR→USD).
   * Empty = no conversion; mismatched currencies reject unless identical.
   */
  PAYMENT_FX_INR_TO_USD: z.string().optional().default(''),

  /** When true, refunds may revoke enrollment (admin can still override per refund) */
  REFUND_REVOKE_ENROLLMENT_DEFAULT: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),

  // Firebase Cloud Messaging (optional)
  FIREBASE_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  /** Private key may contain escaped newlines (\\n) */
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  /** Optional path to Firebase service-account JSON (preferred over pasting private key) */
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional().default(''),

  // Hostinger SMTP (optional — APIs continue when disabled/unavailable)
  EMAIL_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  EMAIL_QUEUE_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  EMAIL_RETRY_LIMIT: z.coerce.number().int().min(0).max(10).default(3),
  EMAIL_FRONTEND_URL: z.string().optional().default(''),
  /** Student app origin for learner emails. Falls back to EMAIL_FRONTEND_URL. */
  EMAIL_STUDENT_FRONTEND_URL: z.string().optional().default(''),
  /** Instructor console origin for instructor emails. */
  EMAIL_INSTRUCTOR_FRONTEND_URL: z.string().optional().default(''),
  /** Admin console origin for admin emails. Falls back to the instructor console URL. */
  EMAIL_ADMIN_FRONTEND_URL: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default('smtp.hostinger.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_SECURE: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_FROM_NAME: z.string().optional().default('SkillBee'),
  SMTP_FROM_EMAIL: z.string().optional().default(''),

  // Microsoft 365 / Exchange Online via Microsoft Graph (preferred transport).
  // App registration with application permission Mail.Send + admin consent.
  MICROSOFT_TENANT_ID: z.string().optional().default(''),
  MICROSOFT_CLIENT_ID: z.string().optional().default(''),
  MICROSOFT_CLIENT_SECRET: z.string().optional().default(''),
  MICROSOFT_SENDER_EMAIL: z.string().optional().default(''),
  /** Display name shown in the From header (falls back to SMTP_FROM_NAME). */
  EMAIL_FROM_NAME: z.string().optional().default(''),
  /** Absolute URL of the logo image embedded in emails (must be publicly reachable). */
  EMAIL_LOGO_URL: z.string().optional().default(''),
  /** Process email jobs inline when Redis/BullMQ unavailable (tests/dev) */
  EMAIL_INLINE_WORKER: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),

  // Microsoft Teams live classes. Separate from MICROSOFT_* mail credentials.
  TEAMS_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  TEAMS_TENANT_ID: z.string().optional().default(''),
  TEAMS_CLIENT_ID: z.string().optional().default(''),
  TEAMS_CLIENT_SECRET: z.string().optional().default(''),
  TEAMS_ORGANIZER_EMAIL: z.string().optional().default(''),
  TEAMS_ORGANIZER_USER_ID: z.string().optional().default(''),
  TEAMS_AUTO_RECORDING_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  TEAMS_WEBHOOK_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  TEAMS_WEBHOOK_PUBLIC_URL: z.string().optional().default(''),
  TEAMS_WEBHOOK_CLIENT_STATE: z.string().optional().default(''),
  TEAMS_ATTENDANCE_SYNC_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  TEAMS_RECORDING_SYNC_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  TEAMS_RECORDING_STORAGE_PROVIDER: z.string().optional().default('local'),
  TEAMS_RECORDING_MAX_SIZE_MB: z.coerce.number().int().positive().default(2048),
  TEAMS_API_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  TEAMS_API_MAX_RETRIES: z.coerce.number().int().min(1).max(8).default(5),
  /** Minutes before class start when the Teams meeting is auto-created */
  LIVE_MEETING_CREATE_BEFORE_MINUTES: z.coerce.number().int().min(0).max(240).default(30),
  /** Minutes before class start when the reminder notification is sent */
  LIVE_MEETING_REMINDER_BEFORE_MINUTES: z.coerce.number().int().min(0).max(240).default(10),
  /** Default window (minutes before start) during which students may join */
  LIVE_MEETING_JOIN_WINDOW_MINUTES: z.coerce.number().int().min(0).max(240).default(30),
  LIVE_MEETING_SCHEDULER_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  LIVE_MEETING_SCHEDULER_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

const data = parsed.data;
if (!data.PLAYBACK_TOKEN_SECRET) {
  data.PLAYBACK_TOKEN_SECRET = data.JWT_ACCESS_SECRET;
}
// Alias preferred Phase 4 names onto existing MAX_* keys
if (data.VIDEO_MAX_SIZE_MB) data.MAX_VIDEO_SIZE_MB = data.VIDEO_MAX_SIZE_MB;
if (data.DOCUMENT_MAX_SIZE_MB) data.MAX_DOCUMENT_SIZE_MB = data.DOCUMENT_MAX_SIZE_MB;
if (!data.TEMP_UPLOAD_ROOT) {
  data.TEMP_UPLOAD_ROOT = `${data.UPLOAD_ROOT}/temporary`;
}
if (!data.PUBLIC_SITE_URL) {
  data.PUBLIC_SITE_URL = data.FRONTEND_BASE_URL || 'http://localhost:3000';
}
if (!data.EMAIL_FRONTEND_URL) {
  data.EMAIL_FRONTEND_URL = data.FRONTEND_BASE_URL || data.PUBLIC_SITE_URL;
}
if (!data.EMAIL_STUDENT_FRONTEND_URL) {
  data.EMAIL_STUDENT_FRONTEND_URL = data.EMAIL_FRONTEND_URL;
}
if (!data.EMAIL_FROM_NAME) {
  data.EMAIL_FROM_NAME = data.SMTP_FROM_NAME || 'SkillBee';
}
if (data.COOKIE_SAME_SITE === 'none' && !(data.COOKIE_SECURE || data.NODE_ENV === 'production')) {
  console.warn(
    'WARNING: COOKIE_SAME_SITE=none requires secure cookies (HTTPS). ' +
      'Set COOKIE_SECURE=true or run with NODE_ENV=production, otherwise browsers will reject the auth cookies.'
  );
}
if (data.FIREBASE_PRIVATE_KEY) {
  data.FIREBASE_PRIVATE_KEY = data.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');
}

export const env = data;
