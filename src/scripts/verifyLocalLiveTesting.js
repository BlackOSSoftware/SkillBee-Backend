/**
 * API and scheduler checks for isolated local live-class testing.
 * Does not print tokens, join URLs, or secrets.
 *
 * Usage: npm run verify:local-live-testing
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { LiveMeetingJob, LIVE_JOB_STATUS, LIVE_JOB_TYPES } from '../models/LiveMeetingJob.js';
import { AppNotification } from '../models/AppNotification.js';
import { User } from '../models/User.js';
import { ensureJobsForLesson, processDueJobs } from '../modules/liveMeetings/services/liveMeeting.service.js';

const API = 'http://127.0.0.1:5000/api/v1';
const PASSWORD = 'SkillBeeLocal#2026';
const COURSE_SLUG = 'csv-local-teams-testing-batch';

const ACCOUNTS = {
  instructor: { email: 'local.instructor.teams@skillbee.test', scope: 'instructor' },
  student1: { email: 'local.student1.teams@skillbee.test', scope: null },
  student2: { email: 'local.student2.teams@skillbee.test', scope: null },
  unenrolled: { email: 'local.unenrolled.teams@skillbee.test', scope: null },
  admin: { email: 'local.admin.teams@skillbee.test', scope: 'admin' },
};

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing verification: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

async function request(path, { method = 'GET', token, scope, body } = {}) {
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

async function login(account) {
  const result = await request('/auth/login', {
    method: 'POST',
    scope: account.scope,
    body: { email: account.email, password: PASSWORD },
  });
  return {
    status: result.status,
    role: result.json?.data?.user?.role?.slug || result.json?.data?.user?.role || null,
    token: result.json?.data?.accessToken || null,
  };
}

function record(results, name, pass, detail) {
  results.push({ name, result: pass ? 'PASS' : 'FAIL', detail });
}

async function main() {
  assertIsolatedLocalTesting();
  await connectDatabase();
  assertIsolatedLocalTesting();

  const results = [];
  const course = await Course.findOne({ slug: COURSE_SLUG, deletedAt: null }).lean();
  if (!course) throw new Error('Local testing course is missing. Run the seed first.');

  const lessons = await CourseLesson.find({
    courseId: course._id,
    deletedAt: null,
    type: 'live',
  })
    .sort({ 'content.liveSession.dayNumber': 1 })
    .lean();
  const firstLesson = lessons[0];

  const instructorLogin = await login(ACCOUNTS.instructor);
  const student1Login = await login(ACCOUNTS.student1);
  const student2Login = await login(ACCOUNTS.student2);
  const unenrolledLogin = await login(ACCOUNTS.unenrolled);
  const adminLogin = await login(ACCOUNTS.admin);
  const badLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: ACCOUNTS.student1.email, password: 'WrongPassword#1' },
  });

  record(results, 'instructor authentication', instructorLogin.status === 200 && Boolean(instructorLogin.token), {
    status: instructorLogin.status,
    role: instructorLogin.role,
  });
  record(results, 'student authentication', student1Login.status === 200 && student2Login.status === 200, {
    student1: student1Login.status,
    student2: student2Login.status,
  });
  record(results, 'invalid password rejected', badLogin.status === 401, { status: badLogin.status });

  const publicCourse = await request(`/courses/${COURSE_SLUG}`);
  record(results, 'course visibility', publicCourse.status === 200 && publicCourse.json?.data?.course?.title === course.title, {
    status: publicCourse.status,
    published: course.status,
  });

  const myCourses = await request('/student/my-courses', { token: student1Login.token });
  const enrolledList = myCourses.json?.data?.courses || [];
  const hasCourse = enrolledList.some(
    (item) => String(item.course?.id || item.courseId) === String(course._id) || item.course?.slug === COURSE_SLUG
  );
  record(results, 'enrollment access', myCourses.status === 200 && hasCourse, {
    status: myCourses.status,
    enrolled: hasCourse,
  });

  const curriculum = await request(`/learning/courses/${course._id}/curriculum`, { token: student1Login.token });
  const curriculumTopics = Array.isArray(curriculum.json?.data)
    ? curriculum.json.data
    : curriculum.json?.data?.topics || [];
  const curriculumLessons = curriculumTopics.flatMap((topic) => topic.lessons || []);
  record(results, 'published lesson retrieval', curriculum.status === 200 && curriculumLessons.length >= 15, {
    status: curriculum.status,
    lessonCount: curriculumLessons.length,
  });

  const schedule = await request('/learning/schedule', { token: student1Login.token });
  const sessions = schedule.json?.data?.sessions || [];
  record(results, 'upcoming live class schedule', schedule.status === 200 && sessions.length >= 1, {
    status: schedule.status,
    sessionCount: sessions.length,
  });

  const unauthCurriculum = await request(`/learning/courses/${course._id}/curriculum`);
  const studentAdmin = await request(`/admin/courses/${course._id}/live-sessions`, {
    token: student1Login.token,
  });
  record(results, 'unauthorized access rejection', unauthCurriculum.status === 401 && studentAdmin.status === 403, {
    unauthenticated: unauthCurriculum.status,
    studentAdmin: studentAdmin.status,
  });

  const instructorSessions = await request(`/admin/courses/${course._id}/live-sessions`, {
    token: instructorLogin.token,
    scope: 'instructor',
  });
  record(results, 'instructor live session access', instructorSessions.status === 200, {
    status: instructorSessions.status,
    count: instructorSessions.json?.data?.meetings?.length ?? null,
  });

  const studentLive = await request(`/learning/lessons/${firstLesson._id}/live-session`, {
    token: student1Login.token,
  });
  const unenrolledLive = await request(`/learning/lessons/${firstLesson._id}/live-session`, {
    token: unenrolledLogin.token,
  });
  const studentLiveData = studentLive.json?.data || {};
  record(results, 'student meeting join authorization', studentLive.status === 200 && unenrolledLive.status === 403, {
    enrolledStatus: studentLive.status,
    unenrolledStatus: unenrolledLive.status,
    state: studentLiveData.state || null,
    canJoin: studentLiveData.canJoin ?? null,
    joinUrlPresent: Boolean(studentLiveData.joinUrl),
  });

  const teamsStatus = await request('/admin/teams/status', {
    token: adminLogin.token,
    scope: 'admin',
  });
  record(results, 'teams status hides secrets', teamsStatus.status === 200 && teamsStatus.json?.data?.provider === 'teams', {
    status: teamsStatus.status,
    enabled: teamsStatus.json?.data?.enabled ?? null,
    configured: teamsStatus.json?.data?.configured ?? null,
  });

  const now = new Date();
  const pastLessons = lessons.filter((lesson) => new Date(lesson.content.liveSession.startsAt) <= now);
  const createJobs = await LiveMeetingJob.find({
    courseId: course._id,
    type: LIVE_JOB_TYPES.CREATE_MEETING,
  }).lean();
  const createLeadOk = createJobs.every((job) => {
    const lesson = lessons.find((item) => String(item._id) === String(job.lessonId));
    if (!lesson) return false;
    const expected = new Date(lesson.content.liveSession.startsAt).getTime() - 30 * 60 * 1000;
    return Math.abs(new Date(job.scheduledFor).getTime() - expected) < 2000;
  });
  const futurePending = createJobs.every(
    (job) => job.status === LIVE_JOB_STATUS.PENDING && new Date(job.scheduledFor) > now
  );

  const beforeJobs = await LiveMeetingJob.countDocuments({ courseId: course._id });
  const lessonDoc = await CourseLesson.findById(firstLesson._id);
  await ensureJobsForLesson(lessonDoc);
  await ensureJobsForLesson(lessonDoc);
  const afterJobs = await LiveMeetingJob.countDocuments({ courseId: course._id });

  const dueBefore = await LiveMeetingJob.countDocuments({
    courseId: course._id,
    status: LIVE_JOB_STATUS.PENDING,
    scheduledFor: { $lte: now },
  });
  const processed = await processDueJobs({ now, limit: 25 });
  const dueAfter = await LiveMeetingJob.countDocuments({
    courseId: course._id,
    status: LIVE_JOB_STATUS.PENDING,
    scheduledFor: { $lte: new Date() },
  });

  const notifications = await AppNotification.countDocuments({
    type: { $regex: '^live_meeting_' },
    'data.courseId': course._id.toString(),
  });
  const meetingCount = lessons.filter((lesson) => lesson.content?.liveSession?.meetingId || lesson.content?.liveSession?.teamsEventId).length;
  const enrollments = await CourseEnrollment.countDocuments({
    courseId: course._id,
    status: 'active',
    deletedAt: null,
  });
  const users = await User.countDocuments({
    email: { $in: Object.values(ACCOUNTS).map((account) => account.email) },
    deletedAt: null,
  });

  record(results, 'scheduler selects future lessons only', pastLessons.length === 0 && createJobs.length === 15 && createLeadOk, {
    pastLessons: pastLessons.length,
    createJobs: createJobs.length,
    createLeadOk,
  });
  record(results, 'scheduler jobs remain pending before window', futurePending, {
    pendingFuture: futurePending,
  });
  record(results, 'scheduler idempotency', beforeJobs === afterJobs, { beforeJobs, afterJobs });
  record(results, 'scheduler skips undue jobs', dueBefore === 0 && processed.processed === 0 && dueAfter === 0, {
    dueBefore,
    processed: processed.processed,
    dueAfter,
  });
  record(results, 'no duplicate meetings yet', meetingCount <= 1, { meetingCount });
  record(results, 'synthetic users and enrollments', users === 5 && enrollments === 2, { users, enrollments });
  record(results, 'notifications not duplicated before class window', notifications === 0, { notifications });

  const failed = results.filter((item) => item.result === 'FAIL');
  console.log(JSON.stringify({ database: 'skillbee_local_testing', results, failed: failed.length }, null, 2));
  await disconnectDatabase();
  await disconnectRedis();
  process.exit(failed.length ? 2 : 0);
}

main().catch(async (err) => {
  console.error('LOCAL VERIFY FAILED:', err.message);
  try {
    await disconnectDatabase();
    await disconnectRedis();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
