import { env } from '../../../config/env.js';
import { COURSE_STATUS } from '../../../config/security.js';
import { AppError } from '../../../utils/AppError.js';
import { Course } from '../../../models/Course.js';
import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { CourseLesson, LIVE_MEETING_STATUS, RECORDING_STATUS } from '../../../models/CourseLesson.js';
import { LiveMeetingJob, LIVE_JOB_TYPES, LIVE_JOB_STATUS } from '../../../models/LiveMeetingJob.js';
import { notifyUser } from '../../notifications/services/notification.service.js';
import { isZoomConfigured, createMeeting, getMeeting, updateMeeting, deleteMeeting } from './zoom.service.js';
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

// ---------------------------------------------------------------------------
// Job scheduling — DB-backed, idempotent via dedupeKey
// ---------------------------------------------------------------------------

/**
 * Rebuild scheduler jobs for a live lesson based on its current schedule.
 * Safe to call on every lesson save — dedupeKey prevents duplicates and
 * stale pending jobs are cancelled when the schedule changes.
 */
export async function ensureJobsForLesson(lesson) {
  if (!isLiveLesson(lesson)) return { scheduled: 0 };
  const live = liveOf(lesson);
  if (!live?.startsAt) {
    await LiveMeetingJob.updateMany(
      { lessonId: lesson._id, status: LIVE_JOB_STATUS.PENDING },
      { $set: { status: LIVE_JOB_STATUS.CANCELLED, lastError: 'schedule_removed' } }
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

  // Cancel pending jobs whose schedule no longer matches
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
  for (const d of desired) {
    const dedupeKey = `${lesson._id}:${d.type}`;
    const existing = await LiveMeetingJob.findOne({ dedupeKey });
    if (existing) {
      if (existing.status === LIVE_JOB_STATUS.PENDING && existing.scheduledFor.getTime() !== d.scheduledFor.getTime()) {
        existing.scheduledFor = d.scheduledFor;
        existing.courseId = lesson.courseId;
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
  return { scheduled };
}

/** Cancel all pending jobs for a lesson (meeting cancelled / lesson deleted). */
export async function cancelJobsForLesson(lessonId) {
  await LiveMeetingJob.updateMany(
    { lessonId, status: { $in: [LIVE_JOB_STATUS.PENDING, LIVE_JOB_STATUS.PROCESSING] } },
    { $set: { status: LIVE_JOB_STATUS.CANCELLED, lastError: 'meeting_cancelled' } }
  );
}

// ---------------------------------------------------------------------------
// Recipients
// ---------------------------------------------------------------------------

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

/** Active enrolled students + course instructors + admins. */
export async function loadMeetingRecipients(courseId) {
  const course = await Course.findOne({ _id: courseId, deletedAt: null })
    .select('instructorIds title')
    .lean();
  if (!course) return { course: null, recipients: [] };

  const enrollments = await CourseEnrollment.find({
    courseId,
    status: 'active',
    deletedAt: null,
  }).select('studentId').lean();

  const ids = new Map();
  for (const e of enrollments) ids.set(e.studentId.toString(), e.studentId);
  for (const iid of course.instructorIds || []) ids.set(iid.toString(), iid);
  for (const aid of await loadAdminUserIds()) ids.set(aid.toString(), aid);

  return { course, recipients: [...ids.values()] };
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

async function notifyClassEvent(lesson, kind) {
  const live = liveOf(lesson);
  if (!live?.startsAt) return { sent: 0 };
  const { course, recipients } = await loadMeetingRecipients(lesson.courseId);
  if (!course || !recipients.length) return { sent: 0 };

  const dayLabel = live.dayNumber ? `Day ${live.dayNumber} — ` : '';
  const when = formatClassTime(live.startsAt, live.timezone);
  const courseTitle = course.title || 'your live class';

  const copy = {
    [LIVE_JOB_TYPES.NOTIFY_READY]: {
      title: 'Your Live Class Meeting Is Ready',
      message: `Your live class meeting is ready. Please get prepared and join your scheduled session.`,
      type: 'live_meeting_ready',
    },
    [LIVE_JOB_TYPES.NOTIFY_REMINDER]: {
      title: 'Your Live Class Starts in 10 Minutes!',
      message: `${courseTitle} — ${dayLabel}${when}. Your scheduled live class will start in 10 minutes. Please be ready to join.`,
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
  }[kind];
  if (!copy) return { sent: 0 };

  const eventKeyBase = `live-meeting:${lesson._id}:${kind}`;
  let sent = 0;
  for (const recipientId of recipients) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const res = await notifyUser({
        recipientId,
        recipientRole: 'student',
        title: copy.title,
        message: copy.message,
        type: copy.type,
        category: 'live_class',
        data: {
          lessonId: lesson._id.toString(),
          courseId: lesson.courseId.toString(),
          courseSlug: undefined,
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
  return { sent };
}

// ---------------------------------------------------------------------------
// Job processors
// ---------------------------------------------------------------------------

async function processCreateMeeting(job) {
  const lesson = await CourseLesson.findOne({ _id: job.lessonId, deletedAt: null });
  if (!lesson || !isLiveLesson(lesson)) return { skipped: 'lesson_missing' };
  const live = liveOf(lesson);
  if (!live?.startsAt) return { skipped: 'no_schedule' };

  // Already created — idempotent
  if (live.zoomMeetingId && live.zoomMeetingStatus !== LIVE_MEETING_STATUS.CANCELLED) {
    return { skipped: 'already_created', meetingId: live.zoomMeetingId };
  }
  if (!isZoomConfigured()) {
    // Leave pending so it retries once Zoom is configured; don't mark failed forever.
    throw new AppError('Zoom not configured', 503, 'ZOOM_NOT_CONFIGURED');
  }

  lesson.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.CREATING;
  await lesson.save();

  const course = await Course.findOne({ _id: lesson.courseId, deletedAt: null }).select('title').lean();
  const dayLabel = live.dayNumber ? ` — Day ${live.dayNumber}` : '';
  const durationMin =
    live.durationMinutes ||
    (live.endsAt ? Math.round((new Date(live.endsAt) - new Date(live.startsAt)) / MIN) : 60);

  const meeting = await createMeeting({
    topic: `${course?.title || 'Live Class'}${dayLabel}: ${lesson.title}`.slice(0, 200),
    startTimeIso: new Date(live.startsAt).toISOString(),
    durationMinutes: durationMin,
    timezone: live.timezone || 'Asia/Kolkata',
    agenda: live.instructions || lesson.description?.replace(/<[^>]+>/g, '').slice(0, 500) || '',
  });

  lesson.content.liveSession.zoomMeetingId = meeting.meetingId;
  lesson.content.liveSession.zoomMeetingUuid = meeting.meetingUuid;
  lesson.content.liveSession.zoomJoinUrl = meeting.joinUrl;
  lesson.content.liveSession.zoomStartUrl = meeting.startUrl;
  lesson.content.liveSession.zoomPassword = meeting.password;
  lesson.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.READY;
  lesson.content.liveSession.zoomCreatedAt = new Date();
  lesson.content.liveSession.meetingProvider = 'zoom';
  lesson.content.liveSession.meetingUrl = meeting.joinUrl;
  await lesson.save();

  return { meetingId: meeting.meetingId };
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
      return notifyClassEvent(lesson, job.type);
    }
    case LIVE_JOB_TYPES.SYNC_STATUS: {
      if (!lesson || !liveOf(lesson)?.zoomMeetingId) return { skipped: 'no_meeting' };
      return syncMeetingFromZoom(lesson);
    }
    case LIVE_JOB_TYPES.SYNC_RECORDING: {
      if (!lesson || !liveOf(lesson)?.zoomMeetingId) return { skipped: 'no_meeting' };
      const { syncRecordingForLesson } = await import('./recording.service.js');
      return syncRecordingForLesson(lesson);
    }
    default:
      return { skipped: 'unknown_type' };
  }
}

/**
 * Claim and process all due jobs. Atomic claim prevents duplicate execution
 * across instances/restarts.
 */
export async function processDueJobs({ limit = 25, now = new Date() } = {}) {
  if (processing) return { processed: 0, busy: true };
  processing = true;
  let processed = 0;
  try {
    const due = await LiveMeetingJob.find({
      status: LIVE_JOB_STATUS.PENDING,
      scheduledFor: { $lte: now },
    })
      .sort({ scheduledFor: 1 })
      .limit(limit)
      .lean();

    for (const candidate of due) {
      // Atomic claim — only one worker wins
      const claimed = await LiveMeetingJob.findOneAndUpdate(
        { _id: candidate._id, status: LIVE_JOB_STATUS.PENDING },
        { $set: { status: LIVE_JOB_STATUS.PROCESSING, claimedAt: new Date() }, $inc: { attempts: 1 } },
        { new: true }
      );
      if (!claimed) continue;

      try {
        const result = await processJob(claimed);
        await LiveMeetingJob.updateOne(
          { _id: claimed._id },
          { $set: { status: LIVE_JOB_STATUS.COMPLETED, processedAt: new Date(), lastError: null }, $set: { 'payload.result': result } }
        );
        processed++;
      } catch (err) {
        const permanent = err?.zoomStatus && err.zoomStatus < 500 && err.zoomStatus !== 429;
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

export function startLiveMeetingScheduler() {
  if (!env.LIVE_MEETING_SCHEDULER_ENABLED || schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    processDueJobs().catch((err) => console.warn('[live-meeting] scheduler tick failed', err.message));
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

// ---------------------------------------------------------------------------
// Zoom status sync
// ---------------------------------------------------------------------------

export async function syncMeetingFromZoom(lesson) {
  const live = liveOf(lesson);
  if (!live?.zoomMeetingId || !isZoomConfigured()) return { skipped: true };
  try {
    const meeting = await getMeeting(live.zoomMeetingId);
    const status = String(meeting.status || '').toLowerCase(); // waiting|started|ended
    const current = live.zoomMeetingStatus;
    if (status === 'started' && current !== LIVE_MEETING_STATUS.LIVE) {
      lesson.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.LIVE;
      await lesson.save();
      notifyClassEvent(lesson, LIVE_JOB_TYPES.NOTIFY_STARTED).catch(() => {});
      return { status: 'live' };
    }
    if (status === 'ended' && current !== LIVE_MEETING_STATUS.ENDED) {
      lesson.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.ENDED;
      if (live.endsAt) lesson.content.liveSession.endsAt = lesson.content.liveSession.endsAt || new Date();
      await lesson.save();
      notifyClassEvent(lesson, LIVE_JOB_TYPES.NOTIFY_COMPLETED).catch(() => {});
      return { status: 'ended' };
    }
    return { status: current };
  } catch (err) {
    console.warn('[live-meeting] zoom status sync failed', lesson._id, err.message);
    return { error: err.message };
  }
}

// ---------------------------------------------------------------------------
// Access + join authorization
// ---------------------------------------------------------------------------

export function computeJoinState(live, now = new Date()) {
  const startsAt = live.startsAt ? new Date(live.startsAt) : null;
  const endsAt = live.endsAt ? new Date(live.endsAt) : null;
  const windowMin = live.joinWindowMinutes ?? env.LIVE_MEETING_JOIN_WINDOW_MINUTES;
  const joinOpensAt = startsAt ? new Date(startsAt.getTime() - windowMin * MIN) : null;
  const joinClosesAt = endsAt || (startsAt ? new Date(startsAt.getTime() + 4 * 60 * MIN) : null);

  let state = 'scheduled';
  if (live.zoomMeetingStatus === LIVE_MEETING_STATUS.CANCELLED) state = 'cancelled';
  else if (live.zoomMeetingStatus === LIVE_MEETING_STATUS.FAILED) state = 'failed';
  else if (live.zoomMeetingStatus === LIVE_MEETING_STATUS.LIVE) state = 'live';
  else if (live.zoomMeetingStatus === LIVE_MEETING_STATUS.ENDED) state = 'ended';
  else if (live.zoomMeetingStatus === LIVE_MEETING_STATUS.READY || live.zoomMeetingStatus === LIVE_MEETING_STATUS.CREATING) {
    if (joinOpensAt && now >= joinOpensAt && now <= joinClosesAt) state = 'joinable';
    else if (joinOpensAt && now < joinOpensAt) state = 'preparing';
    else state = 'ended';
  } else if (startsAt) {
    // No Zoom meeting yet (or manual meetingUrl) — derive lifecycle from the
    // scheduled window so 'ended' only happens after the official end time.
    if (now < joinOpensAt) state = 'scheduled';
    else if (now <= joinClosesAt) state = 'joinable';
    else state = 'ended';
  }
  return { state, joinOpensAt, joinClosesAt };
}

/**
 * Student join authorization. Returns a sanitized payload — joinUrl only when
 * the student is actively enrolled AND inside the join window.
 */
export async function getStudentLiveSession(req, lessonId) {
  const { assertStudentCanAccessLesson } = await import('../../enrollment/services/enrollmentAccess.service.js');
  const { lesson, course, enrollment, isStaff } = await assertStudentCanAccessLesson(req, lessonId);
  if (lesson.type !== 'live') throw new AppError('Not a live lesson', 400, 'NOT_LIVE_LESSON');
  const live = liveOf(lesson);
  if (!live) throw new AppError('Live session not configured', 404, 'LIVE_SESSION_NOT_FOUND');

  const { state, joinOpensAt, joinClosesAt } = computeJoinState(live);
  const canJoin =
    (isStaff || enrollment?.status === 'active') &&
    state === 'joinable' &&
    Boolean(live.zoomJoinUrl);

  // Recording id for playback (only when available)
  let recordingId = null;
  if (live.recordingStatus === RECORDING_STATUS.AVAILABLE) {
    const { LiveRecording } = await import('../../../models/LiveRecording.js');
    const rec = await LiveRecording.findOne({
      lessonId: lesson._id,
      status: 'available',
    }).select('_id').lean();
    recordingId = rec?._id?.toString() || null;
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
    state,
    joinOpensAt,
    joinClosesAt,
    canJoin,
    joinUrl: canJoin ? live.zoomJoinUrl : null,
    meetingId: canJoin ? live.zoomMeetingId : null,
    recording: {
      status: live.recordingStatus || 'not_started',
      availableAt: live.recordingAvailableAt || null,
      recordingId,
    },
  };
}

/** Admin/instructor view — includes host start URL (never sent to students). */
export async function getAdminLiveSession(req, lessonId) {
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  const course = await Course.findOne({ _id: lesson.courseId, deletedAt: null });
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');

  const isAdmin = ['super_admin', 'admin'].includes(req.role);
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
    liveSession: live || null, // full admin object incl. zoomStartUrl
    state,
    zoomConfigured: isZoomConfigured(),
  };
}

/** Admin: start/open the meeting — returns fresh host start URL. */
export async function startMeeting(req, lessonId) {
  const detail = await getAdminLiveSession(req, lessonId);
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  const live = liveOf(lesson);
  if (!live?.zoomMeetingId) {
    throw new AppError('Zoom meeting not created yet', 409, 'MEETING_NOT_READY');
  }
  // Refresh start URL from Zoom (start_url can rotate)
  if (isZoomConfigured()) {
    try {
      const meeting = await getMeeting(live.zoomMeetingId);
      if (meeting.start_url) {
        lesson.content.liveSession.zoomStartUrl = meeting.start_url;
        lesson.content.liveSession.zoomStartUrlIssuedAt = new Date();
        await lesson.save();
      }
    } catch {
      // fall back to stored start URL
    }
  }
  const fresh = liveOf(lesson);
  return {
    lessonId,
    startUrl: fresh.zoomStartUrl || null,
    joinUrl: fresh.zoomJoinUrl || null,
    meetingId: fresh.zoomMeetingId,
    state: detail.state,
  };
}

/** Admin: cancel the Zoom meeting + pending jobs. */
export async function cancelMeeting(req, lessonId) {
  const detail = await getAdminLiveSession(req, lessonId);
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  const live = liveOf(lesson);
  if (live?.zoomMeetingId && isZoomConfigured()) {
    try {
      await deleteMeeting(live.zoomMeetingId);
    } catch (err) {
      // 404 = already gone — fine
      if (err?.zoomStatus !== 404) throw err;
    }
  }
  lesson.content.liveSession.zoomMeetingStatus = LIVE_MEETING_STATUS.CANCELLED;
  await lesson.save();
  await cancelJobsForLesson(lesson._id);
  return { lessonId, cancelled: true };
}

/** Admin: manually trigger meeting creation now (e.g. testing). */
export async function createMeetingNow(req, lessonId) {
  await getAdminLiveSession(req, lessonId);
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!isLiveLesson(lesson)) throw new AppError('Not a live lesson', 400, 'NOT_LIVE_LESSON');
  const result = await processCreateMeeting({ lessonId: lesson._id });
  return { lessonId, ...result };
}

/** Admin: list live meetings for a course (dashboard). */
export async function listCourseLiveMeetings(req, courseId) {
  const course = await Course.findOne({ _id: courseId, deletedAt: null }).select('title instructorIds').lean();
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');
  const isAdmin = ['super_admin', 'admin'].includes(req.role);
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
      zoomMeetingStatus: live.zoomMeetingStatus || 'none',
      recordingStatus: live.recordingStatus || 'not_started',
      recordingAvailableAt: live.recordingAvailableAt || null,
      hasMeeting: Boolean(live.zoomMeetingId),
      joinUrl: live.zoomJoinUrl || null,
      startUrl: live.zoomStartUrl || null, // admin-only endpoint
      state,
    };
  });
}

/** Admin: attendance rows for a lesson. */
export async function listLessonAttendance(req, lessonId) {
  await getAdminLiveSession(req, lessonId);
  const { LiveAttendance } = await import('../../../models/LiveAttendance.js');
  const rows = await LiveAttendance.find({ lessonId, deletedAt: null })
    .sort({ joinTime: 1 })
    .limit(500)
    .lean();
  return rows.map((r) => ({
    id: r._id.toString(),
    studentId: r.studentId ? r.studentId.toString() : null,
    participantName: r.participantName,
    participantEmail: r.participantEmail,
    joinTime: r.joinTime,
    leaveTime: r.leaveTime,
    durationSeconds: r.durationSeconds,
    status: r.status,
    source: r.source,
  }));
}

/** Alias used by webhook/recording modules. */
export { notifyClassEvent as notifyClassEventForLesson };
