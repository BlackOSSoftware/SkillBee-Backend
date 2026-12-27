import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';
import { Course } from '../../../models/Course.js';
import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { CourseLesson, LIVE_MEETING_STATUS, RECORDING_STATUS } from '../../../models/CourseLesson.js';
import { LiveMeetingJob, LIVE_JOB_TYPES, LIVE_JOB_STATUS } from '../../../models/LiveMeetingJob.js';
import { notifyUser } from '../../notifications/services/notification.service.js';
import {
  isTeamsConfigured,
  createMeeting,
  updateMeeting,
  deleteMeeting,
  getMeeting,
  resolveOnlineMeetingId,
} from './teams.service.js';
import { Role } from '../../../models/Role.js';
import { User } from '../../../models/User.js';
import { ROLE_SLUGS } from '../../../config/security.js';

const SCHEDULER_TICK_MS = () => env.LIVE_MEETING_SCHEDULER_INTERVAL_MS;
let schedulerTimer = null;
let processing = false;

const MIN = 60 * 1000;

function minutesBefore(date, minutes) {
  return new Date(new Date(date).getTime() - minutes * MIN);
}

function isLiveLesson(lesson) {
  return lesson?.type === 'live' && lesson?.content?.liveSession;
}

function liveOf(lesson) {
  const live = lesson?.content?.liveSession;
  return live ? (typeof live.toObject === 'function' ? live.toObject() : live) : null;
}

export function meetingStatusOf(live) {
  return live?.meetingStatus || live?.zoomMeetingStatus || LIVE_MEETING_STATUS.NONE;
}

export function authorizedJoinUrl(live) {
  if (!live) return null;
  if (live.meetingProvider && live.meetingProvider !== 'teams' && !live.meetingId && !live.meetingJoinUrl) {
    return null;
  }
  return live.meetingJoinUrl || (live.meetingProvider === 'teams' ? live.meetingUrl : null) || null;
}

function setMeetingStatus(lesson, status) {
  lesson.content.liveSession.meetingStatus = status;
  lesson.content.liveSession.zoomMeetingStatus = status;
}

// ---------------------------------------------------------------------------
// Job scheduling — DB-backed, idempotent via dedupeKey
// ---------------------------------------------------------------------------

export async function ensureJobsForLesson(lesson) {
  if (!isLiveLesson(lesson)) return { scheduled: 0 };
  const live = liveOf(lesson);

  if (lesson.status !== 'published' || !live?.startsAt || meetingStatusOf(live) === LIVE_MEETING_STATUS.CANCELLED) {
    await LiveMeetingJob.updateMany(
      { lessonId: lesson._id, status: LIVE_JOB_STATUS.PENDING },
      { $set: { status: LIVE_JOB_STATUS.CANCELLED, lastError: lesson.status !== 'published' ? 'lesson_not_published' : 'schedule_removed' } }
    );
    return { scheduled: 0 };
  }

  const startsAt = new Date(live.startsAt);
  const endsAt = live.endsAt ? new Date(live.endsAt) : null;
  const createAt = minutesBefore(startsAt, env.LIVE_MEETING_CREATE_BEFORE_MINUTES);
  const remindAt = minutesBefore(startsAt, env.LIVE_MEETING_REMINDER_BEFORE_MINUTES);

  const desired = [
    { type: LIVE_JOB_TYPES.CREATE_MEETING, scheduledFor: createAt },
    { type: LIVE_JOB_TYPES.NOTIFY_READY, scheduledFor: createAt },
    { type: LIVE_JOB_TYPES.NOTIFY_REMINDER, scheduledFor: remindAt },
    { type: LIVE_JOB_TYPES.SYNC_STATUS, scheduledFor: endsAt || new Date(startsAt.getTime() + 4 * 60 * MIN) },
    { type: LIVE_JOB_TYPES.SYNC_RECORDING, scheduledFor: endsAt ? new Date(endsAt.getTime() + 15 * MIN) : new Date(startsAt.getTime() + 90 * MIN) },
  ];

  const keepKeys = desired.map((d) => `${lesson._id}:${d.type}`);
  await LiveMeetingJob.updateMany(
    {
      lessonId: lesson._id,
      status: LIVE_JOB_STATUS.PENDING,
      dedupeKey: { $nin: keepKeys },
    },
    { $set: { status: LIVE_JOB_STATUS.CANCELLED, lastError: 'rescheduled' } }
  );

  let scheduled = 0;
  const scheduleChanged = live.meetingCreatedAt && live.startsAt && lesson._scheduleChanged;
  for (const d of desired) {
    const dedupeKey = `${lesson._id}:${d.type}`;
    const existing = await LiveMeetingJob.findOne({ dedupeKey });
    if (existing) {
      const timeChanged = existing.scheduledFor.getTime() !== d.scheduledFor.getTime();
      if (existing.status === LIVE_JOB_STATUS.PENDING && timeChanged) {
        existing.scheduledFor = d.scheduledFor;
        existing.courseId = lesson.courseId;
        await existing.save();
        scheduled++;
      } else if (
        timeChanged &&
        [LIVE_JOB_STATUS.COMPLETED, LIVE_JOB_STATUS.FAILED, LIVE_JOB_STATUS.CANCELLED].includes(existing.status) &&
        d.scheduledFor.getTime() > Date.now() - MIN
      ) {
        existing.status = LIVE_JOB_STATUS.PENDING;
        existing.scheduledFor = d.scheduledFor;
        existing.attempts = 0;
        existing.lastError = null;
        existing.processedAt = null;
        existing.payload = { startsAt: startsAt.toISOString() };
        await existing.save();
        scheduled++;
      }
      continue;
    }
    await LiveMeetingJob.create({
      lessonId: lesson._id,
      courseId: lesson.courseId,
      type: d.type,
      scheduledFor: d.scheduledFor,
      dedupeKey,
      payload: { startsAt: startsAt.toISOString() },
    });
    scheduled++;
  }
  void scheduleChanged;
  return { scheduled };
}

export async function cancelJobsForLesson(lessonId) {
  await LiveMeetingJob.updateMany(
    { lessonId, status: { $in: [LIVE_JOB_STATUS.PENDING, LIVE_JOB_STATUS.PROCESSING] } },
    { $set: { status: LIVE_JOB_STATUS.CANCELLED, lastError: 'meeting_cancelled' } }
  );
}

async function loadAdminUserIds() {
  const roles = await Role.find({
    slug: { $in: [ROLE_SLUGS.SUPER_ADMIN, ROLE_SLUGS.ADMIN] },
    isActive: true,
  }).select('_id').lean();
  if (!roles.length) return [];
  const users = await User.find({
    roleId: { $in: roles.map((r) => r._id) },
    status: 'active',
    deletedAt: null,
  }).select('_id').lean();
  return users.map((u) => u._id);
}

export async function loadMeetingRecipients(courseId) {
  const course = await Course.findOne({ _id: courseId, deletedAt: null })
    .select('instructorIds title')
    .lean();
  if (!course) return { course: null, recipients: [], roles: new Map() };

  const enrollments = await CourseEnrollment.find({
    courseId,
    status: { $in: ['active', 'completed'] },
    deletedAt: null,
  }).select('studentId').lean();

  const ids = new Map();
  const roles = new Map();
  for (const aid of await loadAdminUserIds()) {
    ids.set(aid.toString(), aid);
    roles.set(aid.toString(), 'admin');
  }
  for (const e of enrollments) {
    ids.set(e.studentId.toString(), e.studentId);
    roles.set(e.studentId.toString(), 'student');
  }
  for (const iid of course.instructorIds || []) {
    ids.set(iid.toString(), iid);
    roles.set(iid.toString(), 'instructor');
  }

  return { course, recipients: [...ids.values()], roles };
}

const EMAIL_NOTICE_KINDS = new Set([LIVE_JOB_TYPES.NOTIFY_READY, LIVE_JOB_TYPES.NOTIFY_REMINDER]);

async function emailClassNotice({ recipients, roles, copy, courseTitle, when, eventKeyBase }) {
  const { studentEmailFrontendUrl, instructorEmailFrontendUrl } = await import(
    '../../../config/emailFrontendUrls.js'
  );
  const { enqueueEmail } = await import('../../email/services/emailQueue.service.js');
  const emailIds = recipients.filter((id) => ['student', 'instructor'].includes(roles.get(id.toString())));
  if (!emailIds.length) return 0;

  const users = await User.find({ _id: { $in: emailIds }, status: 'active', deletedAt: null })
    .select('email firstName lastName')
    .lean();
  let queued = 0;
  for (const user of users) {
    if (!user.email) continue;
    const role = roles.get(user._id.toString());
    const actionUrl =
      role === 'instructor'
        ? `${instructorEmailFrontendUrl()}/live-sessions`
        : `${studentEmailFrontendUrl()}/live-classes`;
    try {
      const res = await enqueueEmail({
        to: user.email,
        templateSlug: 'live_class_reminder',
        eventType: `live_class.${copy.type}`,
        eventKey: `${eventKeyBase}:${user._id}:email`,
        variables: {
          studentName: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'there',
          email: user.email,
          title: copy.title,
          message: copy.message,
          courseName: courseTitle,
          classTime: when,
          actionUrl,
        },
      });
      if (res.queued) queued++;
    } catch (err) {
      console.warn('[live-meeting] email notice failed', user._id, err.message);
    }
  }
  return queued;
}

function minutesUntil(startsAt) {
  return Math.max(0, Math.round((new Date(startsAt).getTime() - Date.now()) / MIN));
}

function startsInLabel(minutes) {
  if (minutes <= 0) return 'now';
  return `in ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

function formatClassTime(startsAt, timezone) {
  try {
    return new Date(startsAt).toLocaleString('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return new Date(startsAt).toISOString();
  }
}

async function notifyClassEvent(lesson, kind, extra = {}) {
  const live = liveOf(lesson);
  if (!live?.startsAt) return { sent: 0 };

  const startsAtMs = new Date(live.startsAt).getTime();
  const endsAtMs = live.endsAt ? new Date(live.endsAt).getTime() : startsAtMs + 4 * 60 * MIN;
  if (EMAIL_NOTICE_KINDS.has(kind) && Date.now() >= endsAtMs) return { skipped: 'class_already_ended' };
  if (
    kind === LIVE_JOB_TYPES.NOTIFY_READY &&
    Date.now() >= startsAtMs - env.LIVE_MEETING_REMINDER_BEFORE_MINUTES * MIN
  ) {
    return { skipped: 'covered_by_reminder' };
  }

  const { course, recipients, roles } = await loadMeetingRecipients(lesson.courseId);
  if (!course || !recipients.length) return { sent: 0 };

  const dayLabel = live.dayNumber ? `Day ${live.dayNumber} — ` : '';
  const when = formatClassTime(live.startsAt, live.timezone);
  const courseTitle = course.title || 'your live class';
  const startsIn = startsInLabel(minutesUntil(live.startsAt));
  const startsInTitle = startsIn === 'now' ? 'Is Starting Now' : `Starts ${startsIn}`;

  const copy = {
    [LIVE_JOB_TYPES.NOTIFY_READY]: {
      title: `Live Class ${startsInTitle}`,
      message: `${courseTitle} — ${dayLabel}${when}. Your live class starts ${startsIn}. Please get ready to join.`,
      type: 'live_meeting_ready',
    },
    [LIVE_JOB_TYPES.NOTIFY_REMINDER]: {
      title: `Live Class ${startsInTitle}`,
      message: `${courseTitle} — ${dayLabel}${when}. Your live class starts ${startsIn}. Please be ready to join.`,
      type: 'live_meeting_reminder',
    },
    [LIVE_JOB_TYPES.NOTIFY_STARTED]: {
      title: 'Live Class Started',
      message: `${courseTitle} — ${dayLabel}has started. Join now!`,
      type: 'live_meeting_started',
    },
    [LIVE_JOB_TYPES.NOTIFY_COMPLETED]: {
      title: 'Live Class Completed',
      message: `${courseTitle} — ${dayLabel}session has ended. The recording will be available soon.`,
      type: 'live_meeting_completed',
    },
    notify_rescheduled: {
      title: 'Live Class Rescheduled',
      message: `${courseTitle} — ${dayLabel}has been rescheduled to ${when}.`,
      type: 'live_meeting_rescheduled',
    },
    notify_cancelled: {
      title: 'Live Class Cancelled',
      message: `${courseTitle} — ${dayLabel}has been cancelled.`,
      type: 'live_meeting_cancelled',
    },
  }[kind];
  if (!copy) return { sent: 0 };

  const stamp = extra.eventStamp || new Date(live.startsAt).toISOString();
  const eventKeyBase = `live-meeting:${lesson._id}:${kind}:${stamp}`;
  let sent = 0;
  for (const recipientId of recipients) {
    try {
      const res = await notifyUser({
        recipientId,
        recipientRole: roles.get(recipientId.toString()) || 'student',
        title: copy.title,
        message: copy.message,
        type: copy.type,
        category: 'live_class',
        data: {
          lessonId: lesson._id.toString(),
          courseId: lesson.courseId.toString(),
          startsAt: live.startsAt,
          timezone: live.timezone,
          dayNumber: live.dayNumber ?? null,
        },
        eventKey: `${eventKeyBase}:${recipientId}`,
      });
      if (!res.duplicate) sent++;
    } catch (err) {
      console.warn('[live-meeting] notify failed', lesson._id, recipientId, err.message);
    }
  }
  const emailed = EMAIL_NOTICE_KINDS.has(kind)
    ? await emailClassNotice({ recipients, roles, copy, courseTitle, when, eventKeyBase })
    : 0;
  return { sent, emailed };
}

function meetingSubject(course, lesson, live) {
  const dayLabel = live.dayNumber ? ` — Day ${live.dayNumber}` : '';
  return `${course?.title || 'Live Class'}${dayLabel}: ${lesson.title}`.slice(0, 200);
}

async function processCreateMeeting(job) {
  const lesson = await CourseLesson.findOne({ _id: job.lessonId, deletedAt: null });
  if (!lesson || !isLiveLesson(lesson)) return { skipped: 'lesson_missing' };
  if (lesson.status !== 'published') return { skipped: 'lesson_not_published' };
  const live = liveOf(lesson);
  if (!live?.startsAt) return { skipped: 'no_schedule' };
  if (live.endsAt && new Date(live.endsAt).getTime() <= Date.now()) {
    return { skipped: 'class_already_ended' };
  }

  if ((live.meetingId || live.teamsEventId) && meetingStatusOf(live) !== LIVE_MEETING_STATUS.CANCELLED) {
    return { skipped: 'already_created', meetingId: live.meetingId || live.teamsEventId };
  }
  if (!isTeamsConfigured()) {
    throw new AppError('Microsoft Teams is not configured', 503, 'TEAMS_NOT_CONFIGURED');
  }

  const claimed = await CourseLesson.findOneAndUpdate(
    {
      _id: lesson._id,
      deletedAt: null,
      $or: [
        { 'content.liveSession.meetingStatus': { $nin: [LIVE_MEETING_STATUS.CREATING, LIVE_MEETING_STATUS.READY, LIVE_MEETING_STATUS.LIVE] } },
        {
          'content.liveSession.meetingStatus': LIVE_MEETING_STATUS.CREATING,
          'content.liveSession.meetingId': null,
          'content.liveSession.teamsEventId': null,
        },
      ],
    },
    { $set: { 'content.liveSession.meetingStatus': LIVE_MEETING_STATUS.CREATING, 'content.liveSession.zoomMeetingStatus': LIVE_MEETING_STATUS.CREATING } },
    { new: true }
  );
  if (!claimed) {
    const fresh = await CourseLesson.findById(lesson._id);
    const current = liveOf(fresh);
    if (current?.meetingId || current?.teamsEventId) {
      return { skipped: 'already_created', meetingId: current.meetingId || current.teamsEventId };
    }
    throw new AppError('Meeting creation already in progress', 409, 'MEETING_CREATING');
  }

  const course = await Course.findOne({ _id: lesson.courseId, deletedAt: null }).select('title').lean();
  const endIso = live.endsAt
    ? new Date(live.endsAt).toISOString()
    : new Date(new Date(live.startsAt).getTime() + (live.durationMinutes || 60) * MIN).toISOString();

  try {
    const meeting = await createMeeting({
      subject: meetingSubject(course, lesson, live),
      startIso: new Date(live.startsAt).toISOString(),
      endIso,
      timezone: live.timezone || 'Asia/Kolkata',
      bodyText: live.instructions || lesson.description?.replace(/<[^>]+>/g, '').slice(0, 500) || '',
    });

    claimed.content.liveSession.meetingProvider = 'teams';
    claimed.content.liveSession.meetingId = meeting.meetingId;
    claimed.content.liveSession.teamsEventId = meeting.eventId;
    claimed.content.liveSession.teamsOrganizerId = meeting.organizerId;
    claimed.content.liveSession.meetingJoinUrl = meeting.joinUrl;
    claimed.content.liveSession.meetingUrl = meeting.joinUrl;
    claimed.content.liveSession.hostMeetingUrl = meeting.joinUrl;
    claimed.content.liveSession.meetingStatus = LIVE_MEETING_STATUS.READY;
    claimed.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.READY;
    claimed.content.liveSession.meetingCreatedAt = new Date();
    claimed.content.liveSession.teamsRecordingPolicyNote = meeting.recordingPolicyNote || null;
    await claimed.save();
    return { meetingId: meeting.meetingId || meeting.eventId };
  } catch (err) {
    claimed.content.liveSession.meetingStatus = LIVE_MEETING_STATUS.FAILED;
    claimed.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.FAILED;
    await claimed.save();
    throw err;
  }
}

export async function syncProviderMeetingSchedule(lesson, previousStartsAt) {
  const live = liveOf(lesson);
  if (!live?.teamsEventId && !live?.meetingId) return { skipped: 'no_meeting' };
  if (!isTeamsConfigured()) return { skipped: 'teams_not_configured' };
  const course = await Course.findOne({ _id: lesson.courseId, deletedAt: null }).select('title').lean();
  const endIso = live.endsAt
    ? new Date(live.endsAt).toISOString()
    : new Date(new Date(live.startsAt).getTime() + (live.durationMinutes || 60) * MIN).toISOString();
  await updateMeeting({
    organizerId: live.teamsOrganizerId,
    eventId: live.teamsEventId,
    meetingId: live.meetingId,
    subject: meetingSubject(course, lesson, live),
    startIso: new Date(live.startsAt).toISOString(),
    endIso,
    timezone: live.timezone || 'Asia/Kolkata',
    bodyText: live.instructions || '',
  });
  if (previousStartsAt && new Date(previousStartsAt).getTime() !== new Date(live.startsAt).getTime()) {
    await notifyClassEvent(lesson, 'notify_rescheduled', { eventStamp: new Date(live.startsAt).toISOString() });
  }
  return { updated: true };
}

export async function cancelProviderMeeting(lesson) {
  const live = liveOf(lesson);
  if ((live?.teamsEventId || live?.meetingId) && isTeamsConfigured()) {
    await deleteMeeting({
      organizerId: live.teamsOrganizerId,
      eventId: live.teamsEventId,
      meetingId: live.meetingId,
    });
  }
  lesson.content.liveSession.meetingStatus = LIVE_MEETING_STATUS.CANCELLED;
  lesson.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.CANCELLED;
  lesson.content.liveSession.meetingJoinUrl = null;
  lesson.content.liveSession.meetingUrl = '';
  lesson.content.liveSession.hostMeetingUrl = null;
  await lesson.save();
  await cancelJobsForLesson(lesson._id);
  await notifyClassEvent(lesson, 'notify_cancelled', { eventStamp: new Date().toISOString() });
}

async function processJob(job) {
  const lesson = await CourseLesson.findOne({ _id: job.lessonId, deletedAt: null });
  switch (job.type) {
    case LIVE_JOB_TYPES.CREATE_MEETING:
      return processCreateMeeting(job);
    case LIVE_JOB_TYPES.NOTIFY_READY:
    case LIVE_JOB_TYPES.NOTIFY_REMINDER:
    case LIVE_JOB_TYPES.NOTIFY_STARTED:
    case LIVE_JOB_TYPES.NOTIFY_COMPLETED: {
      if (!lesson) return { skipped: 'lesson_missing' };
      if (lesson.status !== 'published') return { skipped: 'lesson_not_published' };
      return notifyClassEvent(lesson, job.type);
    }
    case LIVE_JOB_TYPES.SYNC_STATUS: {
      if (!lesson) return { skipped: 'lesson_missing' };
      await ensureLessonMeetingId(lesson);
      if (!liveOf(lesson)?.meetingId) return { skipped: 'no_meeting' };
      const statusResult = await syncMeetingStatus(lesson);
      if (env.TEAMS_ATTENDANCE_SYNC_ENABLED) {
        const { syncAttendanceForLesson } = await import('./recording.service.js');
        await syncAttendanceForLesson(lesson._id).catch((err) => {
          console.warn('[live-meeting] attendance sync failed', lesson._id, err.message);
        });
      }
      return statusResult;
    }
    case LIVE_JOB_TYPES.SYNC_RECORDING: {
      if (!lesson) return { skipped: 'lesson_missing' };
      await ensureLessonMeetingId(lesson);
      if (!liveOf(lesson)?.meetingId) return { skipped: 'no_meeting' };
      const { syncRecordingForLesson } = await import('./recording.service.js');
      return syncRecordingForLesson(lesson);
    }
    default:
      return { skipped: 'unknown_type' };
  }
}

const STALE_PROCESSING_MS = 10 * MIN;
const STALE_RECORDING_MS = 45 * MIN;

/**
 * Jobs left in processing after a crash are reclaimed. Past class notices are
 * cancelled so a late recovery does not send "starting soon" messages.
 */
export async function recoverStaleLiveMeetingJobs(now = new Date()) {
  const stale = await LiveMeetingJob.find({
    status: LIVE_JOB_STATUS.PROCESSING,
    $or: [
      { claimedAt: { $lte: new Date(now.getTime() - STALE_PROCESSING_MS) } },
      { claimedAt: null, updatedAt: { $lte: new Date(now.getTime() - STALE_PROCESSING_MS) } },
    ],
  }).limit(50);

  let recovered = 0;
  for (const job of stale) {
    const recordingJob = job.type === LIVE_JOB_TYPES.SYNC_RECORDING;
    const claimedAt = job.claimedAt || job.updatedAt;
    if (recordingJob && claimedAt && now.getTime() - new Date(claimedAt).getTime() < STALE_RECORDING_MS) {
      const lessonHasMeeting = await CourseLesson.exists({
        _id: job.lessonId,
        deletedAt: null,
        'content.liveSession.meetingId': { $nin: [null, ''] },
      });
      if (lessonHasMeeting) continue;
    }

    const lesson = await CourseLesson.findOne({ _id: job.lessonId, deletedAt: null })
      .select('content.liveSession.endsAt content.liveSession.meetingId')
      .lean();
    const endsAt = lesson?.content?.liveSession?.endsAt ? new Date(lesson.content.liveSession.endsAt) : null;
    const ended = Boolean(endsAt && endsAt.getTime() <= now.getTime());
    const noticeTypes = [
      LIVE_JOB_TYPES.NOTIFY_READY,
      LIVE_JOB_TYPES.NOTIFY_REMINDER,
      LIVE_JOB_TYPES.NOTIFY_STARTED,
      LIVE_JOB_TYPES.CREATE_MEETING,
    ];

    if (ended && noticeTypes.includes(job.type)) {
      job.status = LIVE_JOB_STATUS.CANCELLED;
      job.lastError = 'class_already_ended';
      job.processedAt = now;
    } else if (ended && job.type === LIVE_JOB_TYPES.NOTIFY_COMPLETED && !lesson?.content?.liveSession?.meetingId) {
      job.status = LIVE_JOB_STATUS.CANCELLED;
      job.lastError = 'class_ended_without_meeting';
      job.processedAt = now;
    } else if (job.attempts >= job.maxAttempts) {
      job.status = LIVE_JOB_STATUS.FAILED;
      job.lastError = job.lastError || 'stale_processing';
      job.processedAt = now;
    } else {
      job.status = LIVE_JOB_STATUS.PENDING;
      job.scheduledFor = now;
      job.lastError = 'recovered_stale_processing';
    }
    await job.save();
    recovered++;
  }
  return { recovered };
}

export async function processDueJobs({ limit = 25, now = new Date() } = {}) {
  if (processing) return { processed: 0, busy: true };
  processing = true;
  let processed = 0;
  try {
    await recoverStaleLiveMeetingJobs(now);
    const due = await LiveMeetingJob.find({
      status: LIVE_JOB_STATUS.PENDING,
      scheduledFor: { $lte: now },
    })
      .sort({ scheduledFor: 1 })
      .limit(limit)
      .lean();

    for (const candidate of due) {
      const claimed = await LiveMeetingJob.findOneAndUpdate(
        { _id: candidate._id, status: LIVE_JOB_STATUS.PENDING },
        { $set: { status: LIVE_JOB_STATUS.PROCESSING, claimedAt: new Date() }, $inc: { attempts: 1 } },
        { new: true }
      );
      if (!claimed) continue;

      try {
        const result = await processJob(claimed);
        const retryLater = result?.skipped === 'not_found' || result?.skipped === 'no_files' || result?.skipped === 'recording_not_ready';
        if (retryLater && claimed.attempts < claimed.maxAttempts) {
          await LiveMeetingJob.updateOne(
            { _id: claimed._id },
            {
              $set: {
                status: LIVE_JOB_STATUS.PENDING,
                lastError: result.skipped,
                scheduledFor: new Date(Date.now() + 10 * MIN),
              },
            }
          );
        } else {
          await LiveMeetingJob.updateOne(
            { _id: claimed._id },
            { $set: { status: LIVE_JOB_STATUS.COMPLETED, processedAt: new Date(), lastError: null, 'payload.result': result } }
          );
        }
        processed++;
      } catch (err) {
        const permanent = err?.graphStatus && err.graphStatus < 500 && err.graphStatus !== 429 && err.code !== 'MEETING_CREATING';
        const exhausted = claimed.attempts >= claimed.maxAttempts;
        await LiveMeetingJob.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: permanent || exhausted ? LIVE_JOB_STATUS.FAILED : LIVE_JOB_STATUS.PENDING,
              lastError: String(err.message || err).slice(0, 2000),
              scheduledFor: permanent || exhausted
                ? claimed.scheduledFor
                : new Date(Date.now() + Math.min(5 * claimed.attempts, 30) * MIN),
            },
          }
        );
        console.warn('[live-meeting] job failed', claimed.type, claimed.lessonId, err.message);
      }
    }
    return { processed };
  } finally {
    processing = false;
  }
}

export async function ensureLessonMeetingId(lesson) {
  const live = liveOf(lesson);
  if (!live || live.meetingId || !live.meetingJoinUrl || !live.teamsOrganizerId || !isTeamsConfigured()) {
    return live?.meetingId || null;
  }
  const meetingId = await resolveOnlineMeetingId(live.teamsOrganizerId, live.meetingJoinUrl);
  if (!meetingId) return null;
  lesson.content.liveSession.meetingId = meetingId;
  await lesson.save();
  return meetingId;
}

/**
 * Existing Zoom lessons keep their historical IDs. Upcoming published lessons
 * without a Teams meeting are queued so the scheduler can create a new Teams meeting.
 */
export async function requeueUpcomingTeamsMeetings() {
  const now = new Date();
  const lessons = await CourseLesson.find({
    type: 'live',
    status: 'published',
    deletedAt: null,
    $or: [
      { 'content.liveSession.startsAt': { $gt: now } },
      { 'content.liveSession.endsAt': { $gt: now } },
    ],
    $and: [
      {
        $or: [
          { 'content.liveSession.meetingId': null },
          { 'content.liveSession.meetingId': { $exists: false } },
          { 'content.liveSession.meetingId': '' },
        ],
      },
      {
        $or: [
          { 'content.liveSession.teamsEventId': null },
          { 'content.liveSession.teamsEventId': { $exists: false } },
          { 'content.liveSession.teamsEventId': '' },
        ],
      },
    ],
  });

  let queued = 0;
  for (const lesson of lessons) {
    await ensureJobsForLesson(lesson);
    const createAt = minutesBefore(lesson.content.liveSession.startsAt, env.LIVE_MEETING_CREATE_BEFORE_MINUTES);
    const scheduledFor = createAt.getTime() <= Date.now() ? new Date() : createAt;
    const updated = await LiveMeetingJob.updateOne(
      {
        dedupeKey: `${lesson._id}:${LIVE_JOB_TYPES.CREATE_MEETING}`,
        status: { $in: [LIVE_JOB_STATUS.COMPLETED, LIVE_JOB_STATUS.FAILED, LIVE_JOB_STATUS.CANCELLED] },
      },
      {
        $set: {
          status: LIVE_JOB_STATUS.PENDING,
          attempts: 0,
          lastError: null,
          processedAt: null,
          scheduledFor,
        },
      }
    );
    if (updated.modifiedCount) queued++;
  }
  return { queued, inspected: lessons.length };
}

export function startLiveMeetingScheduler() {
  if (!env.LIVE_MEETING_SCHEDULER_ENABLED || schedulerTimer) return;
  recoverStaleLiveMeetingJobs().catch((err) => {
    console.warn('[live-meeting] stale job recovery failed', err.message);
  });
  requeueUpcomingTeamsMeetings().catch((err) => {
    console.warn('[live-meeting] upcoming Teams requeue failed', err.message);
  });
  schedulerTimer = setInterval(() => {
    processDueJobs().catch((err) => console.warn('[live-meeting] scheduler tick failed', err.message));
    import('./teamsWebhook.service.js')
      .then((mod) => mod.renewTeamsSubscriptionsIfNeeded())
      .catch((err) => console.warn('[teams-webhook] renewal skipped', err.message));
  }, SCHEDULER_TICK_MS());
  if (schedulerTimer.unref) schedulerTimer.unref();
  console.log('[live-meeting] scheduler started, interval', SCHEDULER_TICK_MS(), 'ms');
}

export function stopLiveMeetingScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export async function markMeetingStarted(lesson) {
  const live = liveOf(lesson);
  if (!live || meetingStatusOf(live) === LIVE_MEETING_STATUS.LIVE) return { skipped: true };
  setMeetingStatus(lesson, LIVE_MEETING_STATUS.LIVE);
  lesson.content.liveSession.meetingStartedAt = lesson.content.liveSession.meetingStartedAt || new Date();
  await lesson.save();
  await notifyClassEvent(lesson, LIVE_JOB_TYPES.NOTIFY_STARTED, {
    eventStamp: new Date(live.startsAt).toISOString(),
  });
  return { status: 'live' };
}

export async function markMeetingEnded(lesson) {
  const live = liveOf(lesson);
  if (!live) return { skipped: true };
  const alreadyEnded = meetingStatusOf(live) === LIVE_MEETING_STATUS.ENDED;
  if (!alreadyEnded) {
    setMeetingStatus(lesson, LIVE_MEETING_STATUS.ENDED);
    lesson.content.liveSession.meetingEndedAt = lesson.content.liveSession.meetingEndedAt || new Date();
    await lesson.save();
  }
  await notifyClassEvent(lesson, LIVE_JOB_TYPES.NOTIFY_COMPLETED, {
    eventStamp: new Date(live.startsAt).toISOString(),
  });
  return { status: 'ended' };
}

export async function syncMeetingStatus(lesson) {
  const live = liveOf(lesson);
  if (!live?.meetingId || !live?.teamsOrganizerId || !isTeamsConfigured()) return { skipped: true };
  try {
    const meeting = await getMeeting(live.teamsOrganizerId, live.meetingId);
    const now = Date.now();
    const start = meeting?.startDateTime ? new Date(meeting.startDateTime).getTime() : new Date(live.startsAt).getTime();
    const end = meeting?.endDateTime ? new Date(meeting.endDateTime).getTime() : (live.endsAt ? new Date(live.endsAt).getTime() : start + 4 * 60 * MIN);
    if (now >= end) return markMeetingEnded(lesson);
    if (now >= start && now < end) return markMeetingStarted(lesson);
    return { status: meetingStatusOf(live) };
  } catch (err) {
    console.warn('[live-meeting] teams status sync failed', lesson._id, err.message);
    const now = Date.now();
    if (live.endsAt && now >= new Date(live.endsAt).getTime()) return markMeetingEnded(lesson);
    if (live.startsAt && now >= new Date(live.startsAt).getTime()) return markMeetingStarted(lesson);
    return { error: err.message };
  }
}

export function computeJoinState(live, now = new Date()) {
  const startsAt = live.startsAt ? new Date(live.startsAt) : null;
  const endsAt = live.endsAt ? new Date(live.endsAt) : null;
  const windowMin = live.joinWindowMinutes ?? env.LIVE_MEETING_JOIN_WINDOW_MINUTES;
  const joinOpensAt = startsAt ? new Date(startsAt.getTime() - windowMin * MIN) : null;
  const joinClosesAt = endsAt || (startsAt ? new Date(startsAt.getTime() + 4 * 60 * MIN) : null);
  const status = meetingStatusOf(live);

  let state = 'scheduled';
  if (status === LIVE_MEETING_STATUS.CANCELLED) state = 'cancelled';
  else if (status === LIVE_MEETING_STATUS.FAILED) state = 'failed';
  else if (status === LIVE_MEETING_STATUS.ENDED) state = 'ended';
  else if (status === LIVE_MEETING_STATUS.LIVE) {
    state = joinClosesAt && now > joinClosesAt ? 'ended' : 'live';
  } else if (status === LIVE_MEETING_STATUS.READY || status === LIVE_MEETING_STATUS.CREATING) {
    if (joinOpensAt && now >= joinOpensAt && now <= joinClosesAt) state = 'joinable';
    else if (joinOpensAt && now < joinOpensAt) state = 'preparing';
    else state = 'ended';
  } else if (startsAt) {
    if (now < joinOpensAt) state = 'scheduled';
    else if (now <= joinClosesAt) state = 'joinable';
    else state = 'ended';
  }
  return { state, joinOpensAt, joinClosesAt };
}

function canReceiveJoinUrl(state) {
  return state === 'joinable' || state === 'live';
}

function staffCanReceiveJoinUrl(state) {
  return state !== 'ended' && state !== 'cancelled' && state !== 'failed';
}

export function sanitizeStaffLiveSession(live) {
  if (!live) return null;
  const obj = typeof live.toObject === 'function' ? live.toObject() : { ...live };
  const { zoomPassword, zoomStartUrl, ...safe } = obj;
  const { state } = computeJoinState(safe);
  const canShow = staffCanReceiveJoinUrl(state);
  const joinUrl = safe.meetingJoinUrl || safe.meetingUrl || null;
  return {
    ...safe,
    meetingProvider: safe.meetingProvider || 'teams',
    meetingStatus: meetingStatusOf(safe),
    zoomMeetingStatus: meetingStatusOf(safe),
    meetingJoinUrl: canShow ? joinUrl : null,
    meetingUrl: canShow ? joinUrl : null,
    hostMeetingUrl: canShow ? safe.hostMeetingUrl || joinUrl : null,
  };
}

export function applyStaffLiveSessionVisibility(lessonObject) {
  if (!lessonObject || lessonObject.type !== 'live' || !lessonObject.content?.liveSession) {
    return lessonObject;
  }
  return {
    ...lessonObject,
    content: {
      ...lessonObject.content,
      liveSession: sanitizeStaffLiveSession(lessonObject.content.liveSession),
    },
  };
}

export async function getStudentLiveSession(req, lessonId) {
  const { assertStudentCanAccessLesson } = await import('../../enrollment/services/enrollmentAccess.service.js');
  const { lesson, enrollment, isStaff } = await assertStudentCanAccessLesson(req, lessonId);
  if (lesson.type !== 'live') throw new AppError('Not a live lesson', 400, 'NOT_LIVE_LESSON');
  const live = liveOf(lesson);
  if (!live) throw new AppError('Live session not configured', 404, 'LIVE_SESSION_NOT_FOUND');

  const { state, joinOpensAt, joinClosesAt } = computeJoinState(live);
  const joinUrl = authorizedJoinUrl(live);
  const learningOk = isStaff || enrollment?.status === 'active' || enrollment?.status === 'completed';
  const canJoin =
    learningOk &&
    Boolean(joinUrl) &&
    (isStaff ? staffCanReceiveJoinUrl(state) : canReceiveJoinUrl(state));

  let recordingId = null;
  let recordingStatus = live.recordingStatus || 'not_started';
  const { LiveRecording } = await import('../../../models/LiveRecording.js');
  const rec = await LiveRecording.findOne({
    lessonId: lesson._id,
    status: 'available',
    storageKey: { $nin: [null, ''] },
  })
    .sort({ availableAt: -1, updatedAt: -1 })
    .select('_id availableAt')
    .lean();
  if (rec) {
    recordingId = rec._id.toString();
    recordingStatus = RECORDING_STATUS.AVAILABLE;
  }

  return {
    lessonId: lesson._id.toString(),
    courseId: lesson.courseId.toString(),
    title: lesson.title,
    dayNumber: live.dayNumber ?? null,
    startsAt: live.startsAt || null,
    endsAt: live.endsAt || null,
    timezone: live.timezone || 'Asia/Kolkata',
    durationMinutes: live.durationMinutes ?? null,
    instructions: live.instructions || '',
    meetingProvider: 'teams',
    state,
    joinOpensAt,
    joinClosesAt,
    canJoin,
    joinUrl: canJoin ? joinUrl : null,
    meetingId: canJoin ? live.meetingId || null : null,
    recording: {
      status: recordingStatus,
      availableAt: live.recordingAvailableAt || rec?.availableAt || null,
      recordingId,
    },
  };
}

function staffLiveSession(live) {
  return sanitizeStaffLiveSession(live);
}

export async function getAdminLiveSession(req, lessonId) {
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  const course = await Course.findOne({ _id: lesson.courseId, deletedAt: null });
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');

  const isAdmin = ['super_admin', 'admin'].includes(req.role?.slug);
  const isInstructor = (course.instructorIds || []).some((id) => id.toString() === req.user._id.toString());
  if (!isAdmin && !isInstructor) {
    throw new AppError('Not authorized for this live session', 403, 'FORBIDDEN');
  }
  if (lesson.type !== 'live') throw new AppError('Not a live lesson', 400, 'NOT_LIVE_LESSON');

  const live = liveOf(lesson);
  const { state } = computeJoinState(live || {});
  return {
    lessonId: lesson._id.toString(),
    courseId: lesson.courseId.toString(),
    courseTitle: course.title,
    title: lesson.title,
    liveSession: staffLiveSession(live),
    state,
    teamsConfigured: isTeamsConfigured(),
  };
}

export async function startMeeting(req, lessonId) {
  const detail = await getAdminLiveSession(req, lessonId);
  if (!staffCanReceiveJoinUrl(detail.state)) {
    throw new AppError('This class has ended. The Teams join link is no longer available.', 409, 'MEETING_ENDED');
  }
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  const live = liveOf(lesson);
  const startUrl = live?.hostMeetingUrl || live?.meetingJoinUrl || null;
  if (!startUrl) {
    throw new AppError('Teams meeting not created yet', 409, 'MEETING_NOT_READY');
  }
  return {
    lessonId,
    startUrl,
    joinUrl: live.meetingJoinUrl || startUrl,
    meetingId: live.meetingId || live.teamsEventId || null,
    state: detail.state,
  };
}

export async function cancelMeeting(req, lessonId) {
  await getAdminLiveSession(req, lessonId);
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  await cancelProviderMeeting(lesson);
  return { lessonId, cancelled: true };
}

export async function createMeetingNow(req, lessonId) {
  await getAdminLiveSession(req, lessonId);
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!isLiveLesson(lesson)) throw new AppError('Not a live lesson', 400, 'NOT_LIVE_LESSON');
  if (lesson.status !== 'published') {
    throw new AppError('Publish the lesson before creating a meeting', 422, 'LESSON_NOT_PUBLISHED');
  }
  const result = await processCreateMeeting({ lessonId: lesson._id });
  return { lessonId, ...result };
}

export async function listCourseLiveMeetings(req, courseId) {
  const course = await Course.findOne({ _id: courseId, deletedAt: null }).select('title instructorIds').lean();
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');
  const isAdmin = ['super_admin', 'admin'].includes(req.role?.slug);
  const isInstructor = (course.instructorIds || []).some((id) => id.toString() === req.user._id.toString());
  if (!isAdmin && !isInstructor) throw new AppError('Not authorized', 403, 'FORBIDDEN');

  const lessons = await CourseLesson.find({
    courseId,
    type: 'live',
    deletedAt: null,
    status: { $ne: 'archived' },
  }).sort({ 'content.liveSession.dayNumber': 1, sortOrder: 1 }).lean();

  return lessons.map((l) => {
    const live = l.content?.liveSession || {};
    const { state } = computeJoinState(live);
    return {
      lessonId: l._id.toString(),
      title: l.title,
      dayNumber: live.dayNumber ?? null,
      startsAt: live.startsAt || null,
      endsAt: live.endsAt || null,
      timezone: live.timezone || 'Asia/Kolkata',
      durationMinutes: live.durationMinutes ?? null,
      instructorId: live.instructorId ? live.instructorId.toString() : null,
      meetingProvider: 'teams',
      meetingStatus: meetingStatusOf(live),
      zoomMeetingStatus: meetingStatusOf(live),
      recordingStatus: live.recordingStatus || 'not_started',
      recordingAvailableAt: live.recordingAvailableAt || null,
      hasMeeting: Boolean(live.meetingId || live.teamsEventId),
      meetingId: live.meetingId || null,
      joinUrl: staffCanReceiveJoinUrl(state) ? live.meetingJoinUrl || null : null,
      startUrl: staffCanReceiveJoinUrl(state) ? live.hostMeetingUrl || live.meetingJoinUrl || null : null,
      state,
    };
  });
}

function attendanceEmail(row, usersById) {
  const stored = String(row.participantEmail || '').trim().toLowerCase();
  if (stored) return stored;
  const user = row.studentId ? usersById.get(String(row.studentId)) : null;
  return user?.email ? String(user.email).trim().toLowerCase() : '';
}

export async function buildLessonAttendanceReport(lessonId) {
  const { LiveAttendance } = await import('../../../models/LiveAttendance.js');
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null }).select('courseId title content.liveSession').lean();
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');

  const rows = await LiveAttendance.find({ lessonId })
    .sort({ joinTime: 1 })
    .limit(500)
    .lean();

  const enrollments = await CourseEnrollment.find({
    courseId: lesson.courseId,
    deletedAt: null,
    status: { $in: ['active', 'completed'] },
  })
    .select('studentId status')
    .lean();

  const userIds = [
    ...new Set([
      ...rows.map((row) => (row.studentId ? String(row.studentId) : '')).filter(Boolean),
      ...enrollments.map((row) => String(row.studentId)),
    ]),
  ];
  const users = userIds.length
    ? await User.find({ _id: { $in: userIds }, deletedAt: null }).select('firstName lastName email').lean()
    : [];
  const usersById = new Map(users.map((user) => [String(user._id), user]));

  const attendance = rows.map((row) => {
    const user = row.studentId ? usersById.get(String(row.studentId)) : null;
    const email = attendanceEmail(row, usersById);
    return {
      id: row._id.toString(),
      studentId: row.studentId ? row.studentId.toString() : null,
      participantName: row.participantName || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || '',
      participantEmail: email,
      enrolled: Boolean(row.studentId),
      joinTime: row.joinTime,
      leaveTime: row.leaveTime,
      durationSeconds: row.durationSeconds,
      status: row.status,
      source: row.source,
    };
  });

  const joinedStudentIds = new Set(attendance.map((row) => row.studentId).filter(Boolean));
  const joinedEmails = new Set(attendance.map((row) => row.participantEmail).filter(Boolean));

  const absent = [];
  for (const enrollment of enrollments) {
    const studentId = String(enrollment.studentId);
    const user = usersById.get(studentId);
    const email = user?.email ? String(user.email).trim().toLowerCase() : '';
    if (joinedStudentIds.has(studentId) || (email && joinedEmails.has(email))) continue;
    absent.push({
      studentId,
      name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Student',
      email,
      enrollmentStatus: enrollment.status,
    });
  }

  const live = lesson.content?.liveSession || {};
  return {
    attendance,
    absent,
    summary: {
      joinedCount: attendance.length,
      enrolledJoinedCount: attendance.filter((row) => row.enrolled).length,
      absentCount: absent.length,
      guestCount: attendance.filter((row) => !row.enrolled).length,
      recordingStatus: live.recordingStatus || 'not_started',
    },
  };
}

export async function listLessonAttendance(req, lessonId) {
  await getAdminLiveSession(req, lessonId);
  return buildLessonAttendanceReport(lessonId);
}

export async function buildCourseLiveReport(courseId) {
  const lessons = await CourseLesson.find({
    courseId,
    type: 'live',
    deletedAt: null,
    status: { $ne: 'archived' },
  })
    .sort({ 'content.liveSession.dayNumber': 1, sortOrder: 1 })
    .select('_id title content.liveSession')
    .lean();

  const sessions = [];
  for (const lesson of lessons) {
    const report = await buildLessonAttendanceReport(lesson._id);
    const live = lesson.content?.liveSession || {};
    sessions.push({
      lessonId: lesson._id.toString(),
      title: lesson.title,
      dayNumber: live.dayNumber ?? null,
      startsAt: live.startsAt || null,
      endsAt: live.endsAt || null,
      recordingStatus: report.summary.recordingStatus,
      joinedCount: report.summary.joinedCount,
      enrolledJoinedCount: report.summary.enrolledJoinedCount,
      absentCount: report.summary.absentCount,
      guestCount: report.summary.guestCount,
      joined: report.attendance.map((row) => ({
        name: row.participantName,
        email: row.participantEmail,
        enrolled: row.enrolled,
        durationSeconds: row.durationSeconds,
      })),
      absent: report.absent,
    });
  }

  return {
    sessionCount: sessions.length,
    recordingsAvailable: sessions.filter((session) => session.recordingStatus === 'available').length,
    sessions,
  };
}

export { notifyClassEvent as notifyClassEventForLesson };
