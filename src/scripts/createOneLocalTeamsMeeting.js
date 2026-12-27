/**
 * Create and verify one real Teams meeting for the first local testing lesson.
 * Prints no tokens, secrets, or join URLs.
 *
 * Usage: npm run meeting:local-teams-once
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseLesson } from '../models/CourseLesson.js';

const API = 'http://127.0.0.1:5000/api/v1';
const PASSWORD = 'SkillBeeLocal#2026';
const COURSE_SLUG = 'csv-local-teams-testing-batch';

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing meeting test: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

async function api(path, { method = 'GET', token, scope, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (scope) headers['X-App-Scope'] = scope;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function login(email, scope) {
  const result = await api('/auth/login', {
    method: 'POST',
    scope,
    body: { email, password: PASSWORD },
  });
  if (result.status !== 200 || !result.json?.data?.accessToken) {
    throw new Error(`Login failed for ${email}`);
  }
  return result.json.data.accessToken;
}

function decodeJwtPayload(token) {
  const payload = token.split('.')[1];
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(normalized, 'base64').toString('utf8'));
}

async function graphToken() {
  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(env.TEAMS_TENANT_ID)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.TEAMS_CLIENT_ID,
        client_secret: env.TEAMS_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials',
      }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error('Graph token request failed');
  return body.access_token;
}

async function graphGet(token, path) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

function istParts(iso) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

async function main() {
  assertIsolatedLocalTesting();
  await connectDatabase();
  assertIsolatedLocalTesting();

  if (!env.TEAMS_ENABLED) {
    throw new Error('TEAMS_ENABLED is false in the local testing process environment.');
  }

  const course = await Course.findOne({ slug: COURSE_SLUG, deletedAt: null });
  const lesson = await CourseLesson.findOne({
    courseId: course._id,
    deletedAt: null,
    'content.liveSession.dayNumber': 1,
  });
  if (!lesson) throw new Error('Day 1 lesson not found');

  // Assigned instructors can manage live sessions for their own course.
  // Admin live-session checks currently compare req.role to a slug string.
  const instructorToken = await login('local.instructor.teams@skillbee.test', 'instructor');
  const first = await api(`/admin/lessons/${lesson._id}/live-session/create-now`, {
    method: 'POST',
    token: instructorToken,
    scope: 'instructor',
  });
  const second = await api(`/admin/lessons/${lesson._id}/live-session/create-now`, {
    method: 'POST',
    token: instructorToken,
    scope: 'instructor',
  });

  const fresh = await CourseLesson.findById(lesson._id).lean();
  const live = fresh.content.liveSession;
  const otherMeetings = await CourseLesson.countDocuments({
    courseId: course._id,
    deletedAt: null,
    _id: { $ne: lesson._id },
    $or: [
      { 'content.liveSession.meetingId': { $nin: [null, ''] } },
      { 'content.liveSession.teamsEventId': { $nin: [null, ''] } },
    ],
  });

  const token = await graphToken();
  const claims = decodeJwtPayload(token);
  const organizerId = live.teamsOrganizerId || env.TEAMS_ORGANIZER_USER_ID;
  const eventRes = live.teamsEventId
    ? await graphGet(
        token,
        `/users/${encodeURIComponent(organizerId)}/events/${encodeURIComponent(live.teamsEventId)}?$select=id,subject,start,end,isOnlineMeeting,onlineMeeting,organizer`
      )
    : { status: 0, body: {} };
  const meetingRes = live.meetingId
    ? await graphGet(
        token,
        `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(live.meetingId)}`
      )
    : { status: 0, body: {} };

  const studentToken = await login('local.student1.teams@skillbee.test');
  const unenrolledToken = await login('local.unenrolled.teams@skillbee.test');
  const studentLive = await api(`/learning/lessons/${lesson._id}/live-session`, { token: studentToken });
  const unenrolledLive = await api(`/learning/lessons/${lesson._id}/live-session`, { token: unenrolledToken });

  const expectedStart = istParts(live.startsAt);
  const expectedEnd = istParts(live.endsAt);
  const graphInstant = (value, timeZone) => {
    if (!value) return null;
    const raw = String(value);
    if (raw.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(raw)) return new Date(raw);
    if (!timeZone || timeZone === 'UTC') return new Date(`${raw}Z`);
    if (timeZone === 'Asia/Kolkata' || timeZone === 'India Standard Time') {
      return new Date(`${raw.slice(0, 19)}+05:30`);
    }
    return new Date(raw);
  };
  const eventStartInstant = graphInstant(eventRes.body?.start?.dateTime, eventRes.body?.start?.timeZone);
  const eventEndInstant = graphInstant(eventRes.body?.end?.dateTime, eventRes.body?.end?.timeZone);
  const eventStart = eventStartInstant ? istParts(eventStartInstant.toISOString()) : null;
  const eventEnd = eventEndInstant ? istParts(eventEndInstant.toISOString()) : null;

  const report = {
    database: 'skillbee_local_testing',
    teamsEnabled: Boolean(env.TEAMS_ENABLED),
    createNowStatus: first.status,
    createNowError: first.status >= 400 ? first.json?.error?.code || first.json?.message || null : null,
    retryStatus: second.status,
    retrySkipped: second.json?.data?.skipped || null,
    retryMeetingIdUnchanged: Boolean(live.meetingId) && (second.json?.data?.meetingId === live.meetingId || second.json?.data?.skipped === 'already_created'),
    persisted: {
      meetingIdPresent: Boolean(live.meetingId),
      eventIdPresent: Boolean(live.teamsEventId),
      joinUrlPresent: Boolean(live.meetingJoinUrl),
      provider: live.meetingProvider || null,
      status: live.meetingStatus || null,
      timezone: live.timezone || null,
      organizerStored: Boolean(live.teamsOrganizerId),
    },
    graph: {
      tokenAudience: claims.aud || null,
      eventStatus: eventRes.status,
      calendarEventCreated: eventRes.status === 200 && Boolean(eventRes.body?.id),
      isOnlineMeeting: Boolean(eventRes.body?.isOnlineMeeting),
      eventJoinUrlPresent: Boolean(eventRes.body?.onlineMeeting?.joinUrl),
      eventTimezone: eventRes.body?.start?.timeZone || null,
      lessonTimezone: live.timezone || null,
      eventStartIst: eventStart,
      eventEndIst: eventEnd,
      expectedStartIst: expectedStart,
      expectedEndIst: expectedEnd,
      startMatches: eventStart === expectedStart,
      endMatches: eventEnd === expectedEnd,
      meetingStatus: meetingRes.status,
      meetingIdMatches: Boolean(live.meetingId) && meetingRes.body?.id === live.meetingId,
      meetingJoinUrlPresent: Boolean(meetingRes.body?.joinWebUrl),
      organizerMatchesConfigured:
        !env.TEAMS_ORGANIZER_USER_ID || live.teamsOrganizerId === env.TEAMS_ORGANIZER_USER_ID,
    },
    isolation: {
      otherLessonMeetings: otherMeetings,
    },
    studentJoin: {
      enrolledStatus: studentLive.status,
      state: studentLive.json?.data?.state || null,
      canJoin: studentLive.json?.data?.canJoin ?? null,
      joinUrlPresent: Boolean(studentLive.json?.data?.joinUrl),
      unenrolledStatus: unenrolledLive.status,
      unenrolledJoinUrlPresent: Boolean(unenrolledLive.json?.data?.joinUrl),
    },
  };

  console.log(JSON.stringify(report, null, 2));
  await disconnectDatabase();
  await disconnectRedis();

  const ok =
    (first.status === 201 || first.status === 200) &&
    report.persisted.meetingIdPresent &&
    report.persisted.joinUrlPresent &&
    report.graph.calendarEventCreated &&
    report.graph.meetingIdMatches &&
    report.graph.startMatches &&
    report.graph.endMatches &&
    report.persisted.timezone === 'Asia/Kolkata' &&
    report.isolation.otherLessonMeetings === 0 &&
    report.studentJoin.unenrolledStatus === 403 &&
    !report.studentJoin.unenrolledJoinUrlPresent;
  process.exit(ok ? 0 : 2);
}

main().catch(async (err) => {
  console.error('LOCAL MEETING TEST FAILED:', err.message);
  try {
    await disconnectDatabase();
    await disconnectRedis();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
