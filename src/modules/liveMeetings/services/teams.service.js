import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';

/**
 * Microsoft Teams meeting client (application permissions).
 * Uses a dedicated Teams app registration — not the Graph mail credentials.
 *
 * Meetings are created as calendar-backed Teams events so attendance reports
 * and recordings can be retrieved later. Standalone onlineMeeting resources
 * are not used, because Graph recording APIs do not support meetings that are
 * not associated with a calendar event.
 */

const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

let cachedToken = null;
let cachedOrganizerId = null;

function boolEnv(value) {
  return value === true || value === 'true' || value === '1';
}

export function isTeamsConfigured() {
  return Boolean(
    env.TEAMS_ENABLED &&
      env.TEAMS_TENANT_ID &&
      env.TEAMS_CLIENT_ID &&
      env.TEAMS_CLIENT_SECRET &&
      (env.TEAMS_ORGANIZER_USER_ID || env.TEAMS_ORGANIZER_EMAIL)
  );
}

export function getTeamsStatus() {
  return {
    enabled: Boolean(env.TEAMS_ENABLED),
    configured: isTeamsConfigured(),
    provider: 'teams',
    organizer: env.TEAMS_ORGANIZER_EMAIL ? 'configured' : env.TEAMS_ORGANIZER_USER_ID ? 'configured' : '',
    autoRecording: Boolean(env.TEAMS_AUTO_RECORDING_ENABLED),
    attendanceSync: Boolean(env.TEAMS_ATTENDANCE_SYNC_ENABLED),
    recordingSync: Boolean(env.TEAMS_RECORDING_SYNC_ENABLED),
    webhookEnabled: Boolean(env.TEAMS_WEBHOOK_ENABLED),
  };
}

function graphError(status, body, fallback) {
  const message =
    body?.error?.message ||
    body?.error_description ||
    body?.error ||
    fallback ||
    `Microsoft Graph request failed (${status})`;
  const err = new AppError(String(message).slice(0, 400), status >= 500 ? 502 : 502, 'TEAMS_API_ERROR');
  err.graphStatus = status;
  err.retryable = status === 429 || status >= 500;
  return err;
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAccessToken() {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60_000) return cachedToken.token;

  const body = new URLSearchParams({
    client_id: env.TEAMS_CLIENT_ID,
    client_secret: env.TEAMS_CLIENT_SECRET,
    scope: GRAPH_SCOPE,
    grant_type: 'client_credentials',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.TEAMS_API_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(env.TEAMS_TENANT_ID)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: controller.signal,
      }
    );
  } catch (err) {
    throw new AppError(
      err?.name === 'AbortError' ? 'Microsoft Teams authentication timed out' : 'Microsoft Teams authentication failed',
      502,
      'TEAMS_AUTH_FAILED'
    );
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new AppError('Microsoft Teams authentication failed', 502, 'TEAMS_AUTH_FAILED');
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: now + (Number(data.expires_in) || 3600) * 1000,
  };
  return cachedToken.token;
}

async function graphRequest(method, path, { body, headers, raw, timeoutMs } = {}) {
  if (!isTeamsConfigured()) {
    throw new AppError('Microsoft Teams is not configured', 503, 'TEAMS_NOT_CONFIGURED');
  }

  const maxAttempts = Math.max(1, env.TEAMS_API_MAX_RETRIES);
  let lastError = null;
  const requestTimeout = timeoutMs || (raw ? Math.max(env.TEAMS_API_TIMEOUT_MS, 30 * 60 * 1000) : env.TEAMS_API_TIMEOUT_MS);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const token = await fetchAccessToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeout);
    try {
      const res = await fetch(`${GRAPH_BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(headers || {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (res.status === 204) return null;

      if (res.status === 401 && attempt < maxAttempts) {
        resetTeamsAuthCache();
        lastError = graphError(res.status, { error: { message: 'Microsoft Teams token expired' } });
        continue;
      }

      if (raw) {
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw graphError(res.status, { error: { message: text.slice(0, 200) } }, 'Recording download failed');
        }
        return res;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;

      const err = graphError(res.status, data);
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        const retryAfter = Number(res.headers.get('retry-after'));
        await sleep(Number.isFinite(retryAfter) ? retryAfter * 1000 : Math.min(1000 * attempt, 8000));
        lastError = err;
        continue;
      }
      throw err;
    } catch (err) {
      if (err?.code === 'TEAMS_API_ERROR' || err?.code === 'TEAMS_NOT_CONFIGURED') throw err;
      lastError = new AppError(
        err?.name === 'AbortError' ? 'Microsoft Teams request timed out' : 'Microsoft Teams request failed',
        502,
        'TEAMS_API_ERROR'
      );
      lastError.graphStatus = 504;
      lastError.retryable = true;
      if (attempt >= maxAttempts) throw lastError;
      await sleep(Math.min(1000 * attempt, 8000));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new AppError('Microsoft Teams request failed', 502, 'TEAMS_API_ERROR');
}

export async function resolveOrganizerId() {
  if (env.TEAMS_ORGANIZER_USER_ID) return env.TEAMS_ORGANIZER_USER_ID;
  if (cachedOrganizerId) return cachedOrganizerId;
  const email = env.TEAMS_ORGANIZER_EMAIL;
  const user = await graphRequest('GET', `/users/${encodeURIComponent(email)}?$select=id,mail,userPrincipalName`);
  if (!user?.id) {
    throw new AppError('Teams organizer mailbox was not found', 502, 'TEAMS_ORGANIZER_UNAVAILABLE');
  }
  cachedOrganizerId = user.id;
  return cachedOrganizerId;
}

/** Confirms the app token works and the organizer mailbox is reachable. */
export async function verifyTeamsAccess() {
  const organizerId = await resolveOrganizerId();
  const user = await graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}?$select=id,mail,userPrincipalName`
  );
  return { organizerFound: Boolean(user?.id), organizerMail: user?.mail || user?.userPrincipalName || null };
}

function toGraphDateTime(iso, timezone) {
  const date = new Date(iso);
  const tz = timezone || 'Asia/Kolkata';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  return {
    dateTime: `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`,
    timeZone: tz,
  };
}

async function findOnlineMeetingByJoinUrl(organizerId, joinUrl) {
  const filter = encodeURIComponent(`JoinWebUrl eq '${String(joinUrl).replace(/'/g, "''")}'`);
  const data = await graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings?$filter=${filter}`
  );
  return data?.value?.[0] || null;
}

export async function resolveOnlineMeetingId(organizerId, joinUrl) {
  if (!organizerId || !joinUrl) return null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const meeting = await findOnlineMeetingByJoinUrl(organizerId, joinUrl);
      if (meeting?.id) return meeting.id;
    } catch {
      // The calendar event can exist before Graph indexes the online meeting.
    }
    await sleep(Math.min(1000 * attempt, 4000));
  }
  return null;
}

async function enableAutoRecording(organizerId, meetingId) {
  if (!env.TEAMS_AUTO_RECORDING_ENABLED || !meetingId) return { enabled: false };
  try {
    await graphRequest('PATCH', `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(meetingId)}`, {
      body: { recordAutomatically: true },
    });
    return { enabled: true };
  } catch (err) {
    // Tenant or meeting policy can reject automatic recording. The meeting itself remains usable.
    return { enabled: false, reason: err.message };
  }
}

/**
 * Create a calendar-backed Teams meeting for the configured organizer.
 */
export async function createMeeting({ subject, startIso, endIso, timezone, bodyText }) {
  const organizerId = await resolveOrganizerId();
  const event = await graphRequest('POST', `/users/${encodeURIComponent(organizerId)}/calendar/events`, {
    body: {
      subject: String(subject || 'Live class').slice(0, 200),
      body: { contentType: 'HTML', content: String(bodyText || '').slice(0, 4000) },
      start: toGraphDateTime(startIso, timezone),
      end: toGraphDateTime(endIso, timezone),
      isOnlineMeeting: true,
      onlineMeetingProvider: 'teamsForBusiness',
      allowNewTimeProposals: false,
    },
  });

  const joinUrl = event?.onlineMeeting?.joinUrl || null;
  if (!event?.id || !joinUrl) {
    throw new AppError('Teams meeting was created without a join URL', 502, 'TEAMS_MEETING_INCOMPLETE');
  }

  const meetingId = await resolveOnlineMeetingId(organizerId, joinUrl);
  const recording = await enableAutoRecording(organizerId, meetingId);

  return {
    organizerId,
    eventId: event.id,
    meetingId,
    joinUrl,
    subject: event.subject || subject,
    recordAutomatically: Boolean(recording.enabled),
    recordingPolicyNote: recording.reason || null,
  };
}

export async function getMeeting(organizerId, meetingId) {
  return graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(meetingId)}`
  );
}

export async function updateMeeting({ organizerId, eventId, meetingId, subject, startIso, endIso, timezone, bodyText }) {
  const org = organizerId || (await resolveOrganizerId());
  if (eventId) {
    await graphRequest('PATCH', `/users/${encodeURIComponent(org)}/events/${encodeURIComponent(eventId)}`, {
      body: {
        ...(subject ? { subject: String(subject).slice(0, 200) } : {}),
        ...(bodyText !== undefined ? { body: { contentType: 'HTML', content: String(bodyText || '').slice(0, 4000) } } : {}),
        ...(startIso ? { start: toGraphDateTime(startIso, timezone) } : {}),
        ...(endIso ? { end: toGraphDateTime(endIso, timezone) } : {}),
      },
    });
  }
  if (meetingId && (startIso || endIso || subject)) {
    await graphRequest('PATCH', `/users/${encodeURIComponent(org)}/onlineMeetings/${encodeURIComponent(meetingId)}`, {
      body: {
        ...(subject ? { subject: String(subject).slice(0, 200) } : {}),
        ...(startIso ? { startDateTime: new Date(startIso).toISOString() } : {}),
        ...(endIso ? { endDateTime: new Date(endIso).toISOString() } : {}),
      },
    });
  }
  return { updated: true };
}

export async function deleteMeeting({ organizerId, eventId, meetingId }) {
  const org = organizerId || (await resolveOrganizerId());
  const errors = [];
  if (eventId) {
    try {
      await graphRequest('DELETE', `/users/${encodeURIComponent(org)}/events/${encodeURIComponent(eventId)}`);
    } catch (err) {
      if (err.graphStatus !== 404) errors.push(err.message);
    }
  }
  if (meetingId) {
    try {
      await graphRequest('DELETE', `/users/${encodeURIComponent(org)}/onlineMeetings/${encodeURIComponent(meetingId)}`);
    } catch (err) {
      if (err.graphStatus !== 404) errors.push(err.message);
    }
  }
  if (errors.length && !eventId && !meetingId) {
    throw new AppError(errors[0], 502, 'TEAMS_API_ERROR');
  }
  return { deleted: errors.length === 0, warnings: errors };
}

export async function listAttendanceReports(organizerId, meetingId) {
  const data = await graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(meetingId)}/attendanceReports`
  );
  return data?.value || [];
}

export async function getAttendanceReport(organizerId, meetingId, reportId) {
  return graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(meetingId)}/attendanceReports/${encodeURIComponent(reportId)}?$expand=attendanceRecords`
  );
}

export async function listRecordings(organizerId, meetingId) {
  const data = await graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(meetingId)}/recordings`
  );
  return data?.value || [];
}

export async function downloadRecordingContent(organizerId, meetingId, recordingId) {
  return graphRequest(
    'GET',
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(meetingId)}/recordings/${encodeURIComponent(recordingId)}/content`,
    { raw: true }
  );
}

export async function createRecordingSubscription({ notificationUrl, clientState, expirationDateTime }) {
  return graphRequest('POST', '/subscriptions', {
    body: {
      changeType: 'created',
      notificationUrl,
      resource: "communications/onlineMeetings/getAllRecordings",
      expirationDateTime,
      clientState,
    },
  });
}

export async function renewSubscription(subscriptionId, expirationDateTime) {
  return graphRequest('PATCH', `/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    body: { expirationDateTime },
  });
}

export function resetTeamsAuthCache() {
  cachedToken = null;
  cachedOrganizerId = null;
}

export { boolEnv };
