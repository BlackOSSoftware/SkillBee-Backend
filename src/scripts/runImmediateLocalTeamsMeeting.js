/**
 * Create and verify one immediate local Teams meeting.
 * Does not print tokens, secrets, or join URLs.
 *
 * Usage: npm run meeting:immediate-local-teams
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseLesson } from '../models/CourseLesson.js';

const API = 'http://127.0.0.1:5000/api/v1';
const PASSWORD = 'SkillBeeLocal#2026';
const COURSE_SLUG = 'skillbee-immediate-teams-live-testing';
const EXISTING_COURSE_SLUG = 'csv-local-teams-testing-batch';

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing meeting run: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

function istLabel(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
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
  return {
    status: result.status,
    token: result.json?.data?.accessToken || null,
    role: result.json?.data?.user?.role?.slug || null,
  };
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

function graphInstant(value, timeZone) {
  if (!value) return null;
  const raw = String(value);
  if (raw.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(raw)) return new Date(raw);
  if (!timeZone || timeZone === 'UTC') return new Date(`${raw}Z`);
  if (timeZone === 'Asia/Kolkata' || timeZone === 'India Standard Time') {
    return new Date(`${raw.slice(0, 19)}+05:30`);
  }
  return new Date(raw);
}

async function main() {
  assertIsolatedLocalTesting();
  await connectDatabase();
  assertIsolatedLocalTesting();

  const course = await Course.findOne({ slug: COURSE_SLUG, deletedAt: null });
  const lesson = await CourseLesson.findOne({ courseId: course._id, type: 'live', deletedAt: null });
  if (!course || !lesson) throw new Error('Immediate testing course or lesson is missing.');

  const instructorLogin = await login('local.instructor.teams@skillbee.test', 'instructor');
  const student1Login = await login('local.student1.teams@skillbee.test');
  const student2Login = await login('local.student2.teams@skillbee.test');
  const unenrolledLogin = await login('local.unenrolled.teams@skillbee.test');

  const instructorCourses = await api('/admin/courses', {
    token: instructorLogin.token,
    scope: 'instructor',
  });
  const instructorSessions = await api(`/admin/courses/${course._id}/live-sessions`, {
    token: instructorLogin.token,
    scope: 'instructor',
  });

  const first = await api(`/admin/lessons/${lesson._id}/live-session/create-now`, {
    method: 'POST',
    token: instructorLogin.token,
    scope: 'instructor',
  });
  const second = await api(`/admin/lessons/${lesson._id}/live-session/create-now`, {
    method: 'POST',
    token: instructorLogin.token,
    scope: 'instructor',
  });

  const instructorStart = await api(`/admin/lessons/${lesson._id}/live-session/start`, {
    method: 'POST',
    token: instructorLogin.token,
    scope: 'instructor',
  });

  const fresh = await CourseLesson.findById(lesson._id).lean();
  const live = fresh.content.liveSession;
  const existingCourse = await Course.findOne({ slug: EXISTING_COURSE_SLUG, deletedAt: null }).lean();
  const existingDay1 = existingCourse
    ? await CourseLesson.findOne({
        courseId: existingCourse._id,
        'content.liveSession.dayNumber': 1,
        deletedAt: null,
      }).lean()
    : null;
  const immediateMeetings = await CourseLesson.countDocuments({
    courseId: course._id,
    deletedAt: null,
    $or: [
      { 'content.liveSession.meetingId': { $nin: [null, ''] } },
      { 'content.liveSession.teamsEventId': { $nin: [null, ''] } },
    ],
  });

  const token = await graphToken();
  const organizerId = live.teamsOrganizerId || env.TEAMS_ORGANIZER_USER_ID;
  const eventRes = live.teamsEventId
    ? await graphGet(
        token,
        `/users/${encodeURIComponent(organizerId)}/events/${encodeURIComponent(live.teamsEventId)}?$select=id,subject,start,end,isOnlineMeeting,onlineMeeting`
      )
    : { status: 0, body: {} };
  const meetingRes = live.meetingId
    ? await graphGet(
        token,
        `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(live.meetingId)}`
      )
    : { status: 0, body: {} };

  const eventStart = graphInstant(eventRes.body?.start?.dateTime, eventRes.body?.start?.timeZone);
  const eventEnd = graphInstant(eventRes.body?.end?.dateTime, eventRes.body?.end?.timeZone);

  const student1Live = await api(`/learning/lessons/${lesson._id}/live-session`, { token: student1Login.token });
  const student2Live = await api(`/learning/lessons/${lesson._id}/live-session`, { token: student2Login.token });
  const unenrolledLive = await api(`/learning/lessons/${lesson._id}/live-session`, { token: unenrolledLogin.token });
  const publicCourse = await api(`/courses/${COURSE_SLUG}`);
  const student1Courses = await api('/student/my-courses', { token: student1Login.token });
  const student2Courses = await api('/student/my-courses', { token: student2Login.token });

  const studentHasCourse = (payload) =>
    (payload.json?.data?.courses || []).some((item) => item.course?.slug === COURSE_SLUG);

  const report = {
    database: 'skillbee_local_testing',
    courseId: course._id.toString(),
    lessonId: lesson._id.toString(),
    meetingId: live.meetingId || null,
    startsAtIst: istLabel(new Date(live.startsAt)),
    endsAtIst: istLabel(new Date(live.endsAt)),
    startsAtUtc: new Date(live.startsAt).toISOString(),
    endsAtUtc: new Date(live.endsAt).toISOString(),
    instructorAuth: { status: instructorLogin.status, role: instructorLogin.role },
    studentAuth: { student1: student1Login.status, student2: student2Login.status },
    instructorSeesCourse: instructorSessions.status === 200,
    instructorCourseListStatus: instructorCourses.status,
    publicCourseStatus: publicCourse.status,
    studentEnrollmentsVisible: {
      student1: studentHasCourse(student1Courses),
      student2: studentHasCourse(student2Courses),
    },
    createNowStatus: first.status,
    retryStatus: second.status,
    retrySkipped: second.json?.data?.skipped || null,
    persisted: {
      meetingIdPresent: Boolean(live.meetingId),
      eventIdPresent: Boolean(live.teamsEventId),
      joinUrlPresent: Boolean(live.meetingJoinUrl),
      status: live.meetingStatus || null,
      timezone: live.timezone || null,
      organizerMatches: !env.TEAMS_ORGANIZER_USER_ID || live.teamsOrganizerId === env.TEAMS_ORGANIZER_USER_ID,
    },
    graph: {
      eventStatus: eventRes.status,
      calendarEventCreated: eventRes.status === 200,
      isOnlineMeeting: Boolean(eventRes.body?.isOnlineMeeting),
      meetingStatus: meetingRes.status,
      meetingIdMatches: Boolean(live.meetingId) && meetingRes.body?.id === live.meetingId,
      recordAutomatically: meetingRes.body?.recordAutomatically ?? null,
      startMatches: eventStart ? Math.abs(eventStart.getTime() - new Date(live.startsAt).getTime()) < 2000 : false,
      endMatches: eventEnd ? Math.abs(eventEnd.getTime() - new Date(live.endsAt).getTime()) < 2000 : false,
    },
    instructorJoin: {
      status: instructorStart.status,
      startUrlPresent: Boolean(instructorStart.json?.data?.startUrl),
      meetingIdPresent: Boolean(instructorStart.json?.data?.meetingId),
      state: instructorStart.json?.data?.state || null,
    },
    students: {
      student1: {
        status: student1Live.status,
        state: student1Live.json?.data?.state || null,
        canJoin: student1Live.json?.data?.canJoin ?? null,
        joinUrlPresent: Boolean(student1Live.json?.data?.joinUrl),
        joinUrlMatchesStored: student1Live.json?.data?.joinUrl === live.meetingJoinUrl,
      },
      student2: {
        status: student2Live.status,
        state: student2Live.json?.data?.state || null,
        canJoin: student2Live.json?.data?.canJoin ?? null,
        joinUrlPresent: Boolean(student2Live.json?.data?.joinUrl),
        joinUrlMatchesStored: student2Live.json?.data?.joinUrl === live.meetingJoinUrl,
      },
      unenrolledStatus: unenrolledLive.status,
      unenrolledJoinUrlPresent: Boolean(unenrolledLive.json?.data?.joinUrl),
    },
    isolation: {
      immediateMeetings,
      existingDay1MeetingStillPresent: Boolean(
        existingDay1?.content?.liveSession?.meetingId || existingDay1?.content?.liveSession?.teamsEventId
      ),
    },
  };

  console.log(JSON.stringify(report, null, 2));
  await disconnectDatabase();
  await disconnectRedis();

  const ok =
    instructorLogin.status === 200 &&
    student1Login.status === 200 &&
    student2Login.status === 200 &&
    report.persisted.meetingIdPresent &&
    report.persisted.joinUrlPresent &&
    report.graph.calendarEventCreated &&
    report.graph.meetingIdMatches &&
    report.graph.startMatches &&
    report.graph.endMatches &&
    report.isolation.immediateMeetings === 1 &&
    report.students.unenrolledStatus === 403 &&
    !report.students.unenrolledJoinUrlPresent;
  process.exit(ok ? 0 : 2);
}

main().catch(async (err) => {
  console.error('IMMEDIATE MEETING RUN FAILED:', err.message);
  try {
    await disconnectDatabase();
    await disconnectRedis();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
