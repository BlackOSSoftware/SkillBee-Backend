/**
 * Live class health check for any server.
 *
 *   npm run live:check
 *   npm run live:check -- --hours=72
 *   npm run live:check -- --lesson=<lessonId>
 *   npm run live:check -- --create-test              (creates + deletes one real Teams meeting)
 *   npm run live:check -- --notify-test=user@x.com   (sends one sample reminder: in-app, push, email)
 *
 * Read-only against the database unless --notify-test is used.
 * Never prints secrets, tokens, or Teams join URLs.
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { getFirebaseMessaging, getFirebaseStatus } from '../config/firebase.js';
import {
  instructorEmailFrontendUrl,
  studentEmailFrontendUrl,
} from '../config/emailFrontendUrls.js';
import { Course } from '../models/Course.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { LiveMeetingJob, LIVE_JOB_STATUS, LIVE_JOB_TYPES } from '../models/LiveMeetingJob.js';
import { AppNotification } from '../models/AppNotification.js';
import { EmailLog } from '../models/EmailLog.js';
import { User } from '../models/User.js';
import '../models/Role.js';
import { DeviceToken } from '../models/DeviceToken.js';
import { isGraphMailConfigured } from '../modules/email/services/graphMail.service.js';
import { getSmtpStatus } from '../config/smtp.js';
import {
  createMeeting,
  deleteMeeting,
  getTeamsStatus,
  isTeamsConfigured,
  verifyTeamsAccess,
} from '../modules/liveMeetings/services/teams.service.js';

const MIN = 60 * 1000;
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const [k, ...rest] = a.slice(2).split('=');
      return [k, rest.length ? rest.join('=') : true];
    })
);
const hours = Number(args.hours) > 0 ? Number(args.hours) : 48;

let failures = 0;
let warnings = 0;
const line = (status, label, detail = '') => {
  if (status === 'FAIL') failures++;
  if (status === 'WARN') warnings++;
  console.log(`${status.padEnd(4)}  ${label}${detail ? ` — ${detail}` : ''}`);
};
const section = (title) => console.log(`\n=== ${title} ===`);
const ist = (d) =>
  d
    ? new Date(d).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    : '—';

async function checkConfig() {
  section('Configuration');
  const teams = getTeamsStatus();
  line(env.TEAMS_ENABLED ? 'PASS' : 'FAIL', 'TEAMS_ENABLED', String(env.TEAMS_ENABLED));
  line(
    isTeamsConfigured() ? 'PASS' : 'FAIL',
    'Teams credentials',
    `tenant=${env.TEAMS_TENANT_ID ? 'set' : 'missing'} client=${env.TEAMS_CLIENT_ID ? 'set' : 'missing'} secret=${env.TEAMS_CLIENT_SECRET ? 'set' : 'missing'} organizer=${teams.organizer || 'missing'}`
  );
  line(teams.autoRecording ? 'PASS' : 'WARN', 'Auto recording', String(teams.autoRecording));
  line(teams.attendanceSync ? 'PASS' : 'WARN', 'Attendance sync', String(teams.attendanceSync));
  line(teams.recordingSync ? 'PASS' : 'WARN', 'Recording sync', String(teams.recordingSync));
  line(
    env.LIVE_MEETING_SCHEDULER_ENABLED ? 'PASS' : 'FAIL',
    'Scheduler',
    `enabled=${env.LIVE_MEETING_SCHEDULER_ENABLED} interval=${env.LIVE_MEETING_SCHEDULER_INTERVAL_MS}ms`
  );
  line(
    'INFO',
    'Reminder timing',
    `meeting + first notice ${env.LIVE_MEETING_CREATE_BEFORE_MINUTES} min before, second notice ${env.LIVE_MEETING_REMINDER_BEFORE_MINUTES} min before`
  );

  section('Email & push');
  const smtp = getSmtpStatus();
  const transport = isGraphMailConfigured() ? 'microsoft_graph' : smtp.configured ? 'smtp' : 'none';
  line(env.EMAIL_ENABLED ? 'PASS' : 'FAIL', 'EMAIL_ENABLED', String(env.EMAIL_ENABLED));
  line(transport !== 'none' ? 'PASS' : 'FAIL', 'Email transport', transport);
  line('INFO', 'Student email link', `${studentEmailFrontendUrl()}/live-classes`);
  line('INFO', 'Instructor email link', `${instructorEmailFrontendUrl()}/live-sessions`);
  if (/localhost|127\.0\.0\.1/.test(studentEmailFrontendUrl()) && env.NODE_ENV === 'production') {
    line('WARN', 'Student email link points to localhost');
  }
  if (/localhost|127\.0\.0\.1/.test(instructorEmailFrontendUrl()) && env.NODE_ENV === 'production') {
    line('WARN', 'Instructor email link points to localhost');
  }
  await getFirebaseMessaging().catch(() => null);
  const fb = getFirebaseStatus();
  line(fb.ready ? 'PASS' : 'FAIL', 'Firebase push (app + web)', fb.ready ? 'ready' : fb.error || 'not ready');
}

async function checkTeamsAccess() {
  section('Microsoft Teams access');
  if (!isTeamsConfigured()) {
    line('FAIL', 'Graph access', 'skipped because Teams is not enabled/configured');
    return;
  }
  try {
    const res = await verifyTeamsAccess();
    line(res.organizerFound ? 'PASS' : 'FAIL', 'Graph token + organizer mailbox', res.organizerMail || '');
  } catch (err) {
    line('FAIL', 'Graph token + organizer mailbox', err.message);
    return;
  }

  if (!args['create-test']) {
    line('INFO', 'Real meeting test', 'run with --create-test to create and delete one Teams meeting');
    return;
  }
  let created = null;
  try {
    const start = new Date(Date.now() + 2 * 60 * MIN);
    created = await createMeeting({
      subject: 'SkillBee live check (auto-deleted)',
      startIso: start.toISOString(),
      endIso: new Date(start.getTime() + 30 * MIN).toISOString(),
      timezone: 'Asia/Kolkata',
      bodyText: 'Temporary meeting created by npm run live:check. It is deleted immediately.',
    });
    line(created.joinUrl ? 'PASS' : 'FAIL', 'Create Teams meeting', 'join link received');
    line(created.meetingId ? 'PASS' : 'WARN', 'Online meeting id resolved', created.meetingId ? 'yes' : 'no');
    line(
      created.recordAutomatically ? 'PASS' : 'WARN',
      'Auto recording on meeting',
      created.recordAutomatically ? 'enabled' : created.recordingPolicyNote || 'not enabled'
    );
  } catch (err) {
    line('FAIL', 'Create Teams meeting', err.message);
  } finally {
    if (created) {
      const del = await deleteMeeting({
        organizerId: created.organizerId,
        eventId: created.eventId,
        meetingId: created.meetingId,
      }).catch((err) => ({ deleted: false, warnings: [err.message] }));
      line(del.deleted ? 'PASS' : 'WARN', 'Delete test meeting', del.deleted ? 'deleted' : (del.warnings || []).join('; '));
    }
  }
}

async function noticeCounts(lessonId) {
  const notifications = await AppNotification.aggregate([
    { $match: { 'data.lessonId': lessonId, category: 'live_class' } },
    { $group: { _id: { type: '$type', status: '$deliveryStatus' }, count: { $sum: 1 } } },
  ]);
  const emails = await EmailLog.aggregate([
    { $match: { eventKey: { $regex: `^live-meeting:${lessonId}:` } } },
    { $group: { _id: { type: '$eventType', status: '$status' }, count: { $sum: 1 } } },
  ]);
  const fmt = (rows) =>
    rows.length
      ? rows.map((r) => `${r._id.type}:${r._id.status}=${r.count}`).join(', ')
      : 'none yet';
  return { inApp: fmt(notifications), email: fmt(emails) };
}

async function checkLessons() {
  section(args.lesson ? `Lesson ${args.lesson}` : `Live classes in the next ${hours}h (and running now)`);
  const now = new Date();
  const filter = args.lesson
    ? { _id: args.lesson, type: 'live', deletedAt: null }
    : {
        type: 'live',
        deletedAt: null,
        'content.liveSession.startsAt': { $lte: new Date(now.getTime() + hours * 60 * MIN) },
        $or: [
          { 'content.liveSession.endsAt': { $gte: now } },
          { 'content.liveSession.startsAt': { $gte: new Date(now.getTime() - 4 * 60 * MIN) } },
        ],
      };
  const lessons = await CourseLesson.find(filter).sort({ 'content.liveSession.startsAt': 1 }).limit(50).lean();
  if (!lessons.length) {
    line('INFO', 'No live classes in this window');
    return;
  }

  const courses = await Course.find({ _id: { $in: lessons.map((l) => l.courseId) } })
    .select('title status')
    .lean();
  const courseById = new Map(courses.map((c) => [c._id.toString(), c]));

  for (const lesson of lessons) {
    const live = lesson.content?.liveSession || {};
    const course = courseById.get(lesson.courseId.toString());
    const startsAt = live.startsAt ? new Date(live.startsAt) : null;
    const minsToStart = startsAt ? Math.round((startsAt.getTime() - now.getTime()) / MIN) : null;
    console.log(
      `\n• ${course?.title || 'Unknown course'} → ${lesson.title}\n  lesson=${lesson._id} starts=${ist(startsAt)} ends=${ist(live.endsAt)} (${minsToStart} min from now)`
    );

    if (lesson.status !== 'published') line('WARN', 'Lesson not published', 'no meeting or reminders will be sent');
    if (course && course.status !== 'published') line('WARN', 'Course not published', course.status);

    const hasMeeting = Boolean(live.meetingJoinUrl || live.meetingId || live.teamsEventId);
    const status = live.meetingStatus || 'none';
    if (hasMeeting) {
      line('PASS', 'Teams meeting', `status=${status} joinLink=${live.meetingJoinUrl ? 'yes' : 'no'} recording=${live.recordingStatus || 'none'}`);
    } else if (minsToStart !== null && minsToStart <= env.LIVE_MEETING_CREATE_BEFORE_MINUTES - 3) {
      line('FAIL', 'Teams meeting', `not created yet although class starts in ${minsToStart} min (status=${status})`);
    } else {
      line('INFO', 'Teams meeting', `will be created ${env.LIVE_MEETING_CREATE_BEFORE_MINUTES} min before start`);
    }

    const jobs = await LiveMeetingJob.find({ lessonId: lesson._id }).lean();
    const byType = new Map(jobs.map((j) => [j.type, j]));
    for (const type of [
      LIVE_JOB_TYPES.CREATE_MEETING,
      LIVE_JOB_TYPES.NOTIFY_READY,
      LIVE_JOB_TYPES.NOTIFY_REMINDER,
      LIVE_JOB_TYPES.SYNC_STATUS,
      LIVE_JOB_TYPES.SYNC_RECORDING,
    ]) {
      const job = byType.get(type);
      if (!job) {
        line(lesson.status === 'published' ? 'WARN' : 'INFO', `job ${type}`, 'missing');
        continue;
      }
      const overdue = job.status === LIVE_JOB_STATUS.PENDING && job.scheduledFor.getTime() < now.getTime() - 5 * MIN;
      const result = job.payload?.result?.skipped ? ` result=${job.payload.result.skipped}` : '';
      const detail = `${job.status} at ${ist(job.scheduledFor)} attempts=${job.attempts}${job.lastError ? ` error=${job.lastError}` : ''}${result}`;
      if (job.status === LIVE_JOB_STATUS.FAILED) line('FAIL', `job ${type}`, detail);
      else if (overdue) line('FAIL', `job ${type}`, `${detail} (overdue — is the backend scheduler running?)`);
      else line('PASS', `job ${type}`, detail);
    }

    const counts = await noticeCounts(lesson._id.toString());
    line('INFO', 'In-app / push notices', counts.inApp);
    line('INFO', 'Email notices', counts.email);
  }
}

async function checkSchedulerHeartbeat() {
  section('Scheduler activity');
  const now = new Date();
  const overdue = await LiveMeetingJob.countDocuments({
    status: LIVE_JOB_STATUS.PENDING,
    scheduledFor: { $lt: new Date(now.getTime() - 5 * MIN) },
  });
  const lastDone = await LiveMeetingJob.findOne({ processedAt: { $ne: null } }).sort({ processedAt: -1 }).lean();
  line(overdue ? 'FAIL' : 'PASS', 'Overdue pending jobs', String(overdue));
  line('INFO', 'Last processed job', lastDone ? `${lastDone.type} at ${ist(lastDone.processedAt)}` : 'never');
  const failed = await LiveMeetingJob.find({
    status: LIVE_JOB_STATUS.FAILED,
    updatedAt: { $gte: new Date(now.getTime() - 24 * 60 * MIN) },
  })
    .limit(10)
    .lean();
  line(failed.length ? 'WARN' : 'PASS', 'Failed jobs in last 24h', String(failed.length));
  for (const job of failed) console.log(`        ${job.type} lesson=${job.lessonId} error=${job.lastError || ''}`);
}

async function sendTestNotice(email) {
  section(`Test notice to ${email}`);
  const user = await User.findOne({ email: String(email).toLowerCase(), deletedAt: null })
    .select('_id email firstName lastName')
    .populate('roleId', 'slug')
    .lean();
  if (!user) {
    line('FAIL', 'User', 'not found');
    return;
  }
  const role = user.roleId?.slug || 'student';
  const devices = await DeviceToken.aggregate([
    { $match: { userId: user._id, isActive: true } },
    { $group: { _id: '$platform', count: { $sum: 1 } } },
  ]).catch(() => []);
  line(
    devices.length ? 'PASS' : 'WARN',
    'Registered push devices',
    devices.length ? devices.map((d) => `${d._id}=${d.count}`).join(', ') : 'none (open app/web and allow notifications)'
  );

  const { notifyUser } = await import('../modules/notifications/services/notification.service.js');
  const { enqueueEmail, stopEmailWorker } = await import('../modules/email/services/emailQueue.service.js');
  const stamp = Date.now();
  const title = 'Live Class Starts in 10 minutes';
  const message = 'This is a SkillBee test reminder. Live class notifications are working.';

  const res = await notifyUser({
    recipientId: user._id,
    recipientRole: role,
    title,
    message,
    type: 'live_meeting_reminder',
    category: 'live_class',
    data: { test: 'true' },
    eventKey: `live-check:${user._id}:${stamp}`,
  });
  const d = res.delivery || {};
  line('PASS', 'In-app notification', 'created');
  line(
    d.successCount > 0 ? 'PASS' : 'WARN',
    'Push delivery',
    d.skipped ? `skipped (${d.reason || 'no devices'})` : `success=${d.successCount || 0} failure=${d.failureCount || 0}`
  );

  const actionUrl =
    role === 'student' ? `${studentEmailFrontendUrl()}/live-classes` : `${instructorEmailFrontendUrl()}/live-sessions`;
  const queued = await enqueueEmail({
    to: user.email,
    templateSlug: 'live_class_reminder',
    eventType: 'live_class.test',
    eventKey: `live-check:${user._id}:${stamp}:email`,
    variables: {
      studentName: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'there',
      email: user.email,
      title,
      message,
      courseName: 'SkillBee live check',
      classTime: ist(new Date(Date.now() + 10 * MIN)),
      actionUrl,
    },
  });
  let log = null;
  for (let i = 0; i < 20; i++) {
    log = await EmailLog.findById(queued.emailLogId).lean();
    if (log && !['queued', 'processing'].includes(log.status)) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  const status = log?.status || 'unknown';
  line(status === 'sent' ? 'PASS' : 'FAIL', 'Email delivery', `${status}${log?.lastError ? ` (${log.lastError})` : ''} via ${queued.via || 'n/a'}`);
  await stopEmailWorker().catch(() => undefined);
}

try {
  console.log(`SkillBee live class check — env=${env.NODE_ENV} at ${ist(new Date())} IST`);
  await checkConfig();
  await checkTeamsAccess();
  await connectDatabase();
  await checkSchedulerHeartbeat();
  await checkLessons();
  if (typeof args['notify-test'] === 'string') await sendTestNotice(args['notify-test']);
} catch (err) {
  line('FAIL', 'Check crashed', err.message);
} finally {
  console.log(`\nResult: ${failures} fail, ${warnings} warn`);
  await disconnectDatabase().catch(() => undefined);
  await disconnectRedis().catch(() => undefined);
  process.exit(failures ? 1 : 0);
}
