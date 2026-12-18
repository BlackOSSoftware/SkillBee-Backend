import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';

/**
 * Zoom Server-to-Server OAuth client.
 * Credentials stay server-side only — never exposed to any frontend.
 */

let cachedToken = null; // { token, expiresAt }

export function isZoomConfigured() {
  return Boolean(
    env.ZOOM_ENABLED &&
      env.ZOOM_ACCOUNT_ID &&
      env.ZOOM_CLIENT_ID &&
      env.ZOOM_CLIENT_SECRET &&
      env.ZOOM_HOST_EMAIL
  );
}

export function getZoomStatus() {
  return {
    enabled: env.ZOOM_ENABLED,
    configured: isZoomConfigured(),
    hostEmail: env.ZOOM_HOST_EMAIL ? '***@' + env.ZOOM_HOST_EMAIL.split('@')[1] : '',
    apiBaseUrl: env.ZOOM_API_BASE_URL,
  };
}

async function fetchAccessToken() {
  const basic = Buffer.from(
    `${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`
  ).toString('base64');
  const url = `${env.ZOOM_TOKEN_URL}?grant_type=account_credentials&account_id=${encodeURIComponent(env.ZOOM_ACCOUNT_ID)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new AppError(
      `Zoom OAuth failed (${res.status}): ${text.slice(0, 300)}`,
      502,
      'ZOOM_AUTH_FAILED'
    );
  }
  const data = await res.json();
  return {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000 - 60_000,
  };
}

export async function getAccessToken() {
  if (!isZoomConfigured()) {
    throw new AppError('Zoom integration is not configured', 503, 'ZOOM_NOT_CONFIGURED');
  }
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  cachedToken = await fetchAccessToken();
  return cachedToken.token;
}

/** Test/dev helper — clears the cached token. */
export function _resetTokenCache() {
  cachedToken = null;
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Authenticated Zoom API call with retry + rate-limit handling.
 * Retries on 429/5xx with exponential backoff honoring Retry-After.
 */
export async function zoomApi(method, path, body = undefined) {
  const token = await getAccessToken();
  const url = `${env.ZOOM_API_BASE_URL}${path}`;
  let lastErr = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.status === 204) return { ok: true };

    if (RETRYABLE_STATUS.has(res.status) && attempt < MAX_ATTEMPTS) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 500 * 2 ** (attempt - 1);
      await sleep(Math.min(waitMs, 10_000));
      // Token may have expired mid-retry — refresh once on 401 only.
      continue;
    }

    const text = await res.text().catch(() => '');
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const message =
        payload?.message || payload?.reason || text.slice(0, 300) || `HTTP ${res.status}`;
      const err = new AppError(`Zoom API error: ${message}`, res.status >= 500 ? 502 : res.status, 'ZOOM_API_ERROR');
      err.zoomCode = payload?.code;
      err.zoomStatus = res.status;
      throw err;
    }

    return payload ?? {};
  }

  throw lastErr || new AppError('Zoom API request failed', 502, 'ZOOM_API_ERROR');
}

/**
 * Create a scheduled Zoom meeting for a live class.
 * Security: waiting room ON, join-before-host OFF, passcode generated,
 * cloud recording enabled, no public registration.
 */
export async function createMeeting({
  topic,
  startTimeIso, // UTC ISO string
  durationMinutes = 60,
  timezone = 'Asia/Kolkata',
  agenda = '',
}) {
  const duration = Math.min(Math.max(Math.round(durationMinutes) || 60, 5), 1440);
  const payload = {
    topic: String(topic || 'Live Class').slice(0, 200),
    type: 2, // scheduled meeting
    start_time: startTimeIso,
    duration,
    timezone,
    agenda: String(agenda || '').slice(0, 2000),
    settings: {
      host_video: true,
      participant_video: true,
      join_before_host: false,
      waiting_room: true,
      approval_type: 0, // automatically approve — waiting room still gates entry
      audio: 'both',
      auto_recording: 'cloud',
      cloud_recording_option: 'record_speaker_view',
      mute_upon_entry: true,
      meeting_authentication: false,
    },
  };

  const data = await zoomApi('POST', `/users/${encodeURIComponent(env.ZOOM_HOST_EMAIL)}/meetings`, payload);
  return {
    meetingId: String(data.id),
    meetingUuid: data.uuid,
    joinUrl: data.join_url,
    startUrl: data.start_url,
    password: data.password || '',
    timezone: data.timezone || timezone,
  };
}

export async function getMeeting(meetingId) {
  return zoomApi('GET', `/meetings/${encodeURIComponent(meetingId)}`);
}

export async function updateMeeting(meetingId, patch = {}) {
  const allowed = {};
  if (patch.topic) allowed.topic = String(patch.topic).slice(0, 200);
  if (patch.startTimeIso) allowed.start_time = patch.startTimeIso;
  if (patch.durationMinutes) allowed.duration = Math.min(Math.max(Math.round(patch.durationMinutes), 5), 1440);
  if (patch.timezone) allowed.timezone = patch.timezone;
  if (patch.agenda !== undefined) allowed.agenda = String(patch.agenda || '').slice(0, 2000);
  if (Object.keys(allowed).length === 0) return { ok: true };
  return zoomApi('PATCH', `/meetings/${encodeURIComponent(meetingId)}`, allowed);
}

export async function deleteMeeting(meetingId) {
  return zoomApi('DELETE', `/meetings/${encodeURIComponent(meetingId)}`);
}

/** Fetch cloud recordings for a meeting (used by webhook reconciliation). */
export async function getMeetingRecordings(meetingId) {
  return zoomApi('GET', `/meetings/${encodeURIComponent(meetingId)}/recordings`);
}

/**
 * Fetch a fresh download URL for a recording file.
 * Zoom download URLs expire — always call this at playback time.
 */
export async function getRecordingDownloadUrl(meetingId, recordingFileId) {
  const data = await zoomApi(
    'GET',
    `/meetings/${encodeURIComponent(meetingId)}/recordings/${encodeURIComponent(recordingFileId)}`
  );
  return data?.download_url || data?.play_url || null;
}

/** Past meeting participants (attendance report) — requires Zoom Pro+ report scope. */
export async function getPastMeetingParticipants(meetingId) {
  return zoomApi(
    'GET',
    `/past_meetings/${encodeURIComponent(meetingId)}/participants`
  );
}
