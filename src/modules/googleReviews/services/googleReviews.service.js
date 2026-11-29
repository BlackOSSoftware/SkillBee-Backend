import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';
import { GoogleReview } from '../../../models/GoogleReview.js';
import { GoogleIntegrationSettings } from '../../../models/GoogleIntegrationSettings.js';
import { CourseReview } from '../../../models/CourseReview.js';
import { REVIEW_STATUS } from '../../../config/security.js';
import { deleteCache, getOrSetCache } from '../../../services/cache/cache.service.js';

const SETTINGS_KEY = 'default';
const PUBLIC_CACHE_KEY = 'testimonials:public';
const GOOGLE_API_BASE = 'https://mybusiness.googleapis.com/v4';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FETCH_TIMEOUT_MS = 20_000;
const SYNC_HISTORY_LIMIT = 20;

// Prevents concurrent sync runs (double-click / parallel requests).
let syncInFlight = null;

export function isGoogleEnvConfigured() {
  return Boolean(
    env.GOOGLE_REVIEWS_ENABLED &&
      env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET &&
      env.GOOGLE_REFRESH_TOKEN
  );
}

/** Effective account/location: DB settings win, env vars act as defaults. */
function effectiveLocation(settings) {
  return {
    accountId: settings.accountId || env.GOOGLE_BUSINESS_ACCOUNT_ID || '',
    locationId: settings.locationId || env.GOOGLE_BUSINESS_LOCATION_ID || '',
  };
}

/** Strip anything token-like from upstream error text before logging/returning. */
function sanitizeGoogleError(text) {
  return String(text || '')
    .replace(/ya29\.[A-Za-z0-9_\-]+/g, '[redacted-token]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, 500);
}

function googleApiError(status, bodyText, endpoint) {
  const clean = sanitizeGoogleError(bodyText);
  const hints = {
    400: 'Bad request — check accountId/locationId format.',
    401: 'Unauthorized — OAuth token rejected (expired/revoked or wrong client).',
    403: 'Permission denied — Business Profile API not enabled, token lacks business.manage scope, or the account/location is not accessible to this OAuth client.',
    404: 'Not found — accountId or locationId does not exist or is not visible to this account.',
    429: 'Quota exceeded — Google API rate limit reached; retry later.',
  };
  console.error(`[google-reviews] ${endpoint} -> HTTP ${status}: ${clean}`);
  return new AppError(
    `Google API ${status} on ${endpoint}. ${hints[status] || ''} ${clean}`.trim(),
    502,
    `GOOGLE_API_${status}`
  );
}

async function getSettingsDoc() {
  let doc = await GoogleIntegrationSettings.findOne({ key: SETTINGS_KEY });
  if (!doc) doc = await GoogleIntegrationSettings.create({ key: SETTINGS_KEY });
  return doc;
}

export async function getIntegrationStatus() {
  const doc = await getSettingsDoc();
  const envConfigured = isGoogleEnvConfigured();
  const { accountId, locationId } = effectiveLocation(doc);
  const configured = Boolean(envConfigured && accountId && locationId);
  const base = doc.toAdminObject(envConfigured);
  return { ...base, accountId, locationId, configured };
}

export async function updateIntegrationSettings(input, userId) {
  const doc = await getSettingsDoc();
  if (input.accountId !== undefined) doc.accountId = input.accountId;
  if (input.locationId !== undefined) doc.locationId = input.locationId;
  doc.syncedBy = userId || doc.syncedBy;
  await doc.save();
  await deleteCache(PUBLIC_CACHE_KEY);
  const { accountId, locationId } = effectiveLocation(doc);
  const envConfigured = isGoogleEnvConfigured();
  return {
    ...doc.toAdminObject(envConfigured),
    accountId,
    locationId,
    configured: Boolean(envConfigured && accountId && locationId),
  };
}

async function getAccessToken() {
  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: env.GOOGLE_REFRESH_TOKEN,
    grant_type: 'refresh_token',
  });
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error(`[google-reviews] oauth2 token -> HTTP ${res.status}: ${sanitizeGoogleError(text)}`);
    throw new AppError(
      `Google OAuth token request failed (HTTP ${res.status}). Check GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN.`,
      502,
      'GOOGLE_OAUTH_FAILED'
    );
  }
  const json = await res.json();
  if (!json.access_token) {
    throw new AppError('Google OAuth response missing access_token', 502, 'GOOGLE_OAUTH_FAILED');
  }
  return json.access_token;
}

async function fetchReviewsPage(accountId, locationId, accessToken, pageToken) {
  const params = new URLSearchParams({ pageSize: '50' });
  if (pageToken) params.set('pageToken', pageToken);
  const url = `${GOOGLE_API_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locationId)}/reviews?${params}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw googleApiError(res.status, text, `reviews(${locationId})`);
  }
  return res.json();
}

async function fetchAllGoogleReviews(accountId, locationId, accessToken) {
  const reviews = [];
  let pageToken = null;
  let averageRating = null;
  let totalReviewCount = null;
  // Safety cap: 20 pages × 50 = 1000 reviews max per sync.
  for (let i = 0; i < 20; i += 1) {
    const page = await fetchReviewsPage(accountId, locationId, accessToken, pageToken);
    if (Array.isArray(page.reviews)) reviews.push(...page.reviews);
    if (page.averageRating != null) averageRating = page.averageRating;
    if (page.totalReviewCount != null) totalReviewCount = page.totalReviewCount;
    pageToken = page.nextPageToken || null;
    if (!pageToken) break;
  }
  return { reviews, averageRating, totalReviewCount };
}

function mapGoogleReview(raw) {
  const reviewer = raw.reviewer || {};
  return {
    externalReviewId: String(raw.reviewId || ''),
    authorName: String(reviewer.displayName || 'Google user').slice(0, 200),
    authorProfileImage: reviewer.profilePhotoUrl ? String(reviewer.profilePhotoUrl).slice(0, 1000) : null,
    authorProfileUrl: reviewer.profileUrl ? String(reviewer.profileUrl).slice(0, 1000) : null,
    reviewText: String(raw.comment || '').slice(0, 8000),
    rating: Number(raw.starRating) || 0,
    publishedAt: raw.createTime ? new Date(raw.createTime) : new Date(),
    updatedAtGoogle: raw.updateTime ? new Date(raw.updateTime) : null,
    googleMapsReviewUrl: raw.reviewUrl ? String(raw.reviewUrl).slice(0, 1000) : null,
    sourceAttribution: 'Google Reviews',
    isDeleted: false,
    lastSyncedAt: new Date(),
  };
}

/**
 * Full sync: fetch all pages from Google Business Profile API, upsert by
 * externalReviewId, mark reviews missing from the response as isDeleted
 * (audit history preserved — never hard-deleted).
 */
function recordSync(settings, entry) {
  settings.syncHistory = settings.syncHistory || [];
  settings.syncHistory.push(entry);
  if (settings.syncHistory.length > SYNC_HISTORY_LIMIT) {
    settings.syncHistory = settings.syncHistory.slice(-SYNC_HISTORY_LIMIT);
  }
}

export async function syncGoogleReviews(req) {
  if (syncInFlight) {
    throw new AppError('A Google reviews sync is already running.', 409, 'SYNC_IN_PROGRESS');
  }
  syncInFlight = (async () => {
    const settings = await getSettingsDoc();
    const envConfigured = isGoogleEnvConfigured();
    const { accountId, locationId } = effectiveLocation(settings);
    const triggeredBy = req?.user?._id || null;

    if (!envConfigured || !accountId || !locationId) {
      settings.lastSyncStatus = 'not_configured';
      settings.lastSyncError = !envConfigured
        ? 'Google OAuth credentials are not configured in environment variables.'
        : 'Google accountId/locationId are not configured.';
      settings.lastSyncAt = new Date();
      recordSync(settings, {
        at: settings.lastSyncAt,
        status: 'not_configured',
        fetched: 0,
        inserted: 0,
        updated: 0,
        error: settings.lastSyncError,
        triggeredBy,
      });
      await settings.save();
      throw new AppError(settings.lastSyncError, 400, 'GOOGLE_NOT_CONFIGURED');
    }

    try {
      const accessToken = await getAccessToken();
      const { reviews, averageRating, totalReviewCount } = await fetchAllGoogleReviews(
        accountId,
        locationId,
        accessToken
      );

      const seenIds = new Set();
      const ops = [];
      for (const raw of reviews) {
        const mapped = mapGoogleReview(raw);
        if (!mapped.externalReviewId || mapped.rating < 1 || mapped.rating > 5) continue;
        seenIds.add(mapped.externalReviewId);
        ops.push({
          updateOne: {
            filter: { externalReviewId: mapped.externalReviewId },
            update: { $set: mapped },
            upsert: true,
          },
        });
      }
      let inserted = 0;
      let updated = 0;
      if (ops.length) {
        const result = await GoogleReview.bulkWrite(ops, { ordered: false });
        inserted = result.upsertedCount || 0;
        updated = result.modifiedCount || 0;
      }

      // Mark reviews absent from this sync as deleted on Google (keep records).
      await GoogleReview.updateMany(
        { externalReviewId: { $nin: [...seenIds] }, isDeleted: false },
        { $set: { isDeleted: true, lastSyncedAt: new Date() } }
      );

      settings.lastSyncAt = new Date();
      settings.lastSyncStatus = 'success';
      settings.lastSyncError = null;
      settings.lastSyncFetched = ops.length;
      settings.lastSyncInserted = inserted;
      settings.lastSyncUpdated = updated;
      settings.totalReviewCount = totalReviewCount ?? seenIds.size;
      settings.averageRating = averageRating ?? null;
      settings.syncedBy = triggeredBy || settings.syncedBy;
      recordSync(settings, {
        at: settings.lastSyncAt,
        status: 'success',
        fetched: ops.length,
        inserted,
        updated,
        error: null,
        triggeredBy,
      });
      await settings.save();

      await deleteCache(PUBLIC_CACHE_KEY);
      await deleteCache('google-reviews:public');

      return {
        synced: seenIds.size,
        fetched: ops.length,
        inserted,
        updated,
        totalReviewCount: settings.totalReviewCount,
        averageRating: settings.averageRating,
        lastSyncAt: settings.lastSyncAt,
      };
    } catch (err) {
      settings.lastSyncAt = new Date();
      settings.lastSyncStatus = 'error';
      settings.lastSyncError = String(err?.message || err).slice(0, 2000);
      recordSync(settings, {
        at: settings.lastSyncAt,
        status: 'error',
        fetched: 0,
        inserted: 0,
        updated: 0,
        error: settings.lastSyncError,
        triggeredBy,
      });
      await settings.save();
      throw err;
    }
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export async function listAdminGoogleReviews(query = {}) {
  const page = Number(query.page) || 1;
  const limit = Math.min(Number(query.limit) || 20, 100);
  const filter = {};
  if (query.isDeleted !== undefined) filter.isDeleted = query.isDeleted === 'true' || query.isDeleted === true;
  if (query.rating) {
    const r = Number(query.rating);
    if (r >= 1 && r <= 5) filter.rating = r;
  }
  if (query.search) {
    const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ authorName: rx }, { reviewText: rx }];
  }
  const [rows, total] = await Promise.all([
    GoogleReview.find(filter)
      .sort({ publishedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GoogleReview.countDocuments(filter),
  ]);
  return {
    reviews: rows.map((r) => ({
      id: r._id.toString(),
      source: 'GOOGLE',
      externalReviewId: r.externalReviewId,
      authorName: r.authorName,
      authorProfileImage: r.authorProfileImage,
      authorProfileUrl: r.authorProfileUrl,
      reviewText: r.reviewText,
      rating: r.rating,
      publishedAt: r.publishedAt,
      googleMapsReviewUrl: r.googleMapsReviewUrl,
      sourceAttribution: r.sourceAttribution,
      isDeleted: r.isDeleted,
      lastSyncedAt: r.lastSyncedAt,
      createdAt: r.createdAt,
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

async function listPublicGoogleReviews() {
  return getOrSetCache('google-reviews:public', 300, async () => {
    const rows = await GoogleReview.find({ isDeleted: false })
      .sort({ publishedAt: -1 })
      .limit(500)
      .lean();
    return rows.map((r) => ({
      id: r._id.toString(),
      source: 'GOOGLE',
      externalReviewId: r.externalReviewId,
      authorName: r.authorName,
      authorProfileImage: r.authorProfileImage,
      authorProfileUrl: r.authorProfileUrl,
      reviewText: r.reviewText,
      rating: r.rating,
      publishedAt: r.publishedAt,
      googleMapsReviewUrl: r.googleMapsReviewUrl,
      sourceAttribution: r.sourceAttribution,
    }));
  });
}

async function listSkillbeeReviews() {
  const rows = await CourseReview.find({ deletedAt: null, status: REVIEW_STATUS.APPROVED })
    .sort({ createdAt: -1 })
    .limit(500)
    .populate('studentId', 'firstName lastName profileImage')
    .lean();
  return rows.map((r) => {
    const name = [r.studentId?.firstName, r.studentId?.lastName].filter(Boolean).join(' ').trim();
    return {
      id: r._id.toString(),
      source: 'SKILLBEE',
      authorName: name || 'SkillBee Student',
      authorProfileImage: r.studentId?.profileImage?.secureUrl || r.studentId?.profileImage?.url || null,
      authorProfileUrl: null,
      reviewText: r.comment || '',
      rating: r.rating ?? null,
      publishedAt: r.createdAt,
      sourceAttribution: 'SkillBee Student Review',
    };
  });
}

/**
 * Unified public testimonials feed — merges approved SkillBee student reviews
 * with synced Google Business Profile reviews. Merged + paginated in memory
 * (both sources capped at 500 rows each).
 */
export async function listPublicTestimonials(query = {}) {
  const source = ['all', 'google', 'skillbee'].includes(query.source) ? query.source : 'all';
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(Math.max(1, Number(query.limit) || 12), 50);

  return getOrSetCache(`${PUBLIC_CACHE_KEY}:${source}:${page}:${limit}`, 300, async () => {
    const [skillbee, google, settings] = await Promise.all([
      source === 'google' ? Promise.resolve([]) : listSkillbeeReviews(),
      source === 'skillbee' ? Promise.resolve([]) : listPublicGoogleReviews(),
      getSettingsDoc().then((d) => d.toAdminObject(isGoogleEnvConfigured())),
    ]);

    const merged = [...skillbee, ...google].sort(
      (a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)
    );

    const total = merged.length;
    const start = (page - 1) * limit;
    const reviews = merged.slice(start, start + limit);

    const googleCount = google.length;
    const googleRatings = google.map((g) => g.rating).filter((r) => r >= 1 && r <= 5);
    const googleAvg =
      googleRatings.length > 0
        ? Number((googleRatings.reduce((a, b) => a + b, 0) / googleRatings.length).toFixed(2))
        : null;

    return {
      reviews,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
      summary: {
        googleReviewCount: settings.totalReviewCount || googleCount,
        googleAverageRating: settings.averageRating ?? googleAvg,
        skillbeeReviewCount: skillbee.length,
        googleConfigured: settings.configured,
        googleLastSyncAt: settings.lastSyncAt,
      },
    };
  });
}
