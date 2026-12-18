import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';
import { Course } from '../../../models/Course.js';
import { CourseLesson, RECORDING_STATUS } from '../../../models/CourseLesson.js';
import { LiveRecording, LIVE_RECORDING_STATUS } from '../../../models/LiveRecording.js';
import { LiveAttendance } from '../../../models/LiveAttendance.js';
import { User } from '../../../models/User.js';
import { notifyUser } from '../../notifications/services/notification.service.js';
import { isZoomConfigured, getMeetingRecordings, getRecordingDownloadUrl, zoomApi } from './zoom.service.js';
import { loadMeetingRecipients } from './liveMeeting.service.js';

function liveOf(lesson) {
  const live = lesson?.content?.liveSession;
  return live ? (typeof live.toObject === 'function' ? live.toObject() : live) : null;
}

// ---------------------------------------------------------------------------
// Recording sync (scheduler + webhook reconciliation)
// ---------------------------------------------------------------------------

/**
 * Pull Zoom cloud recordings for a lesson's meeting and upsert LiveRecording.
 * Marks lesson.recordingStatus accordingly. Idempotent via unique
 * (lessonId, zoomMeetingUuid).
 */
export async function syncRecordingForLesson(lesson) {
  const live = liveOf(lesson);
  if (!live?.zoomMeetingId || !live?.zoomMeetingUuid) return { skipped: 'no_meeting' };
  if (!isZoomConfigured()) return { skipped: 'zoom_not_configured' };

  let data;
  try {
    data = await getMeetingRecordings(live.zoomMeetingId);
  } catch (err) {
    // 404 = meeting/recordings not found yet — stay processing
    if (err?.zoomStatus === 404) return { skipped: 'not_found' };
    throw err;
  }

  const recording = data?.recording_files?.length ? data : null;
  if (!recording) {
    // No files yet — keep processing unless meeting ended long ago
    return { skipped: 'no_files' };
  }

  const files = (recording.recording_files || []).map((f) => ({
    zoomFileId: String(f.id || ''),
    fileType: f.file_type || '',
    fileExtension: f.file_extension || '',
    fileSizeBytes: Number(f.file_size || 0),
    playUrl: f.play_url || '',
    downloadUrl: f.download_url || '',
    recordingStart: f.recording_start ? new Date(f.recording_start) : null,
    recordingEnd: f.recording_end ? new Date(f.recording_end) : null,
  }));

  // Prefer MP4 video; fall back to first playable file
  const playFile =
    files.find((f) => f.fileType === 'MP4' && f.fileExtension === 'MP4') ||
    files.find((f) => f.fileType === 'MP4') ||
    files[0];

  const status = files.length ? LIVE_RECORDING_STATUS.AVAILABLE : LIVE_RECORDING_STATUS.PROCESSING;
  const durationSeconds = Number(recording.duration || 0);
  const totalSize = files.reduce((s, f) => s + (f.fileSizeBytes || 0), 0);

  const rec = await LiveRecording.findOneAndUpdate(
    { lessonId: lesson._id, zoomMeetingUuid: live.zoomMeetingUuid },
    {
      $set: {
        courseId: lesson.courseId,
        zoomMeetingId: live.zoomMeetingId,
        zoomMeetingUuid: live.zoomMeetingUuid,
        zoomRecordingId: String(recording.uuid || recording.id || ''),
        status,
        playFileId: playFile?.zoomFileId || '',
        files,
        durationSeconds,
        totalSizeBytes: totalSize,
        availableAt: status === LIVE_RECORDING_STATUS.AVAILABLE ? new Date() : null,
        lastSyncedAt: new Date(),
        lastError: null,
      },
    },
    { upsert: true, new: true }
  );

  lesson.content.liveSession.recordingStatus =
    status === LIVE_RECORDING_STATUS.AVAILABLE
      ? RECORDING_STATUS.AVAILABLE
      : RECORDING_STATUS.PROCESSING;
  if (status === LIVE_RECORDING_STATUS.AVAILABLE) {
    lesson.content.liveSession.recordingAvailableAt = lesson.content.liveSession.recordingAvailableAt || new Date();
  }
  await lesson.save();

  // Recording-ready notification (once)
  if (status === LIVE_RECORDING_STATUS.AVAILABLE && !rec.notifiedAt) {
    await notifyRecordingReady(lesson, rec);
    rec.notifiedAt = new Date();
    await rec.save();
  }

  return { status, files: files.length };
}

async function notifyRecordingReady(lesson, rec) {
  const live = liveOf(lesson);
  const { course, recipients } = await loadMeetingRecipients(lesson.courseId);
  if (!course || !recipients.length) return;
  const dayLabel = live?.dayNumber ? `Day ${live.dayNumber} — ` : '';
  for (const recipientId of recipients) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await notifyUser({
        recipientId,
        recipientRole: 'student',
        title: 'Recording Available',
        message: `The recording for ${course.title} — ${dayLabel}${lesson.title} is now available.`,
        type: 'live_recording_ready',
        category: 'live_class',
        data: {
          lessonId: lesson._id.toString(),
          courseId: lesson.courseId.toString(),
          recordingId: rec._id.toString(),
        },
        eventKey: `live-recording:${rec._id}:${recipientId}`,
      });
    } catch (err) {
      console.warn('[live-recording] notify failed', err.message);
    }
  }
}

// ---------------------------------------------------------------------------
// Secure playback — fresh authenticated URL, never a stored permanent link
// ---------------------------------------------------------------------------

/**
 * Returns a fresh Zoom download URL for the recording's playable file.
 * Requires active enrollment (student) or staff role (admin/instructor).
 */
export async function getRecordingPlayback(req, recordingId) {
  const rec = await LiveRecording.findOne({ _id: recordingId }).lean();
  if (!rec || rec.status !== LIVE_RECORDING_STATUS.AVAILABLE) {
    throw new AppError('Recording not available', 404, 'RECORDING_NOT_AVAILABLE');
  }
  const lesson = await CourseLesson.findOne({ _id: rec.lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  const course = await Course.findOne({ _id: rec.courseId, deletedAt: null });
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');

  const isAdmin = ['super_admin', 'admin'].includes(req.role);
  const isInstructor = (course.instructorIds || []).some((id) => id.toString() === req.user._id.toString());

  if (!isAdmin && !isInstructor) {
    const { assertStudentCanAccessLesson } = await import('../../enrollment/services/enrollmentAccess.service.js');
    const { enrollment } = await assertStudentCanAccessLesson(req, rec.lessonId);
    if (enrollment?.status !== 'active') {
      throw new AppError('Active enrollment required', 403, 'NOT_ENROLLED');
    }
  }

  if (!isZoomConfigured() || !rec.zoomMeetingId) {
    throw new AppError('Recording provider unavailable', 503, 'ZOOM_NOT_CONFIGURED');
  }

  const fileId = rec.playFileId || rec.files?.[0]?.zoomFileId;
  if (!fileId) throw new AppError('No playable recording file', 404, 'NO_PLAYABLE_FILE');

  // Fresh URL — Zoom download URLs expire; never cache as permanent.
  const freshUrl = await getRecordingDownloadUrl(rec.zoomMeetingId, fileId);
  if (!freshUrl) throw new AppError('Recording URL unavailable', 502, 'RECORDING_URL_FAILED');

  return {
    recordingId: rec._id.toString(),
    lessonId: rec.lessonId.toString(),
    title: lesson.title,
    playbackUrl: freshUrl,
    expiresNote: 'URL is short-lived — request again if playback fails',
    durationSeconds: rec.durationSeconds,
    fileType: rec.files?.find((f) => f.zoomFileId === fileId)?.fileType || 'MP4',
  };
}

/** List recordings for admin (per course or lesson). */
export async function listRecordings(req, { courseId, lessonId } = {}) {
  const filter = {};
  if (courseId) filter.courseId = courseId;
  if (lessonId) filter.lessonId = lessonId;
  const rows = await LiveRecording.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  return rows.map((r) => ({
    id: r._id.toString(),
    lessonId: r.lessonId.toString(),
    courseId: r.courseId.toString(),
    status: r.status,
    durationSeconds: r.durationSeconds,
    totalSizeBytes: r.totalSizeBytes,
    availableAt: r.availableAt,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  }));
}

// ---------------------------------------------------------------------------
// Zoom webhook handling — attendance + recording events
// ---------------------------------------------------------------------------

/**
 * Handle a verified Zoom webhook event payload.
 * Events: recording.completed, meeting.started, meeting.ended,
 *         participant_joined, participant_left (webinar/meeting).
 */
export async function handleZoomEvent(event) {
  const eventType = event?.event;
  const payload = event?.payload?.object || {};
  const meetingId = payload.id ? String(payload.id) : payload.uuid || null;
  const meetingUuid = payload.uuid || null;

  switch (eventType) {
    case 'recording.completed': {
      const lesson = await findLessonByMeeting(meetingId, meetingUuid);
      if (!lesson) return { handled: false, reason: 'lesson_not_found' };
      const result = await syncRecordingForLesson(lesson);
      return { handled: true, result };
    }
    case 'meeting.started': {
      const lesson = await findLessonByMeeting(meetingId, meetingUuid);
      if (!lesson) return { handled: false, reason: 'lesson_not_found' };
      const live = liveOf(lesson);
      if (live && live.zoomMeetingStatus !== 'live') {
        lesson.content.liveSession.zoomMeetingStatus = 'live';
        await lesson.save();
        const { notifyClassEventForLesson } = await import('./liveMeeting.service.js');
        await notifyClassEventForLesson?.(lesson, 'notify_started').catch(() => {});
      }
      return { handled: true };
    }
    case 'meeting.ended': {
      const lesson = await findLessonByMeeting(meetingId, meetingUuid);
      if (!lesson) return { handled: false, reason: 'lesson_not_found' };
      const live = liveOf(lesson);
      if (live && live.zoomMeetingStatus !== 'ended') {
        lesson.content.liveSession.zoomMeetingStatus = 'ended';
        await lesson.save();
      }
      // Schedule a recording sync shortly after end (Zoom needs processing time)
      const { LiveMeetingJob, LIVE_JOB_TYPES, LIVE_JOB_STATUS } = await import('../../../models/LiveMeetingJob.js');
      await LiveMeetingJob.findOneAndUpdate(
        { dedupeKey: `${lesson._id}:${LIVE_JOB_TYPES.SYNC_RECORDING}` },
        {
          $setOnInsert: {
            lessonId: lesson._id,
            courseId: lesson.courseId,
            type: LIVE_JOB_TYPES.SYNC_RECORDING,
            scheduledFor: new Date(Date.now() + 10 * 60 * 1000),
            status: LIVE_JOB_STATUS.PENDING,
            payload: {},
          },
        },
        { upsert: true }
      );
      return { handled: true };
    }
    case 'participant_joined':
    case 'participant_left': {
      const lesson = await findLessonByMeeting(meetingId, meetingUuid);
      if (!lesson) return { handled: false, reason: 'lesson_not_found' };
      await recordAttendanceEvent(lesson, payload, eventType);
      return { handled: true };
    }
    default:
      return { handled: false, reason: 'ignored_event' };
  }
}

async function findLessonByMeeting(meetingId, meetingUuid) {
  const or = [];
  if (meetingId) or.push({ 'content.liveSession.zoomMeetingId': String(meetingId) });
  if (meetingUuid) or.push({ 'content.liveSession.zoomMeetingUuid': String(meetingUuid) });
  if (!or.length) return null;
  return CourseLesson.findOne({ $or: or, deletedAt: null, type: 'live' });
}

async function recordAttendanceEvent(lesson, participant, eventType) {
  const email = String(participant?.participant?.email || participant?.email || '').trim().toLowerCase();
  const name = String(participant?.participant?.user_name || participant?.user_name || participant?.participant?.name || '').trim();
  const joinTime = participant?.participant?.join_time
    ? new Date(participant.participant.join_time)
    : participant?.join_time
      ? new Date(participant.join_time)
      : new Date();

  // Match participant email → SkillBee user (student)
  let studentId = null;
  if (email) {
    const user = await User.findOne({ email, deletedAt: null }).select('_id').lean();
    if (user) studentId = user._id;
  }

  // Dedupe bucket: lesson + participant + join minute
  const bucket = Math.floor(new Date(joinTime).getTime() / 60000);
  const dedupeKey = `${lesson._id}:${email || name || 'guest'}:${bucket}:${eventType === 'participant_left' ? 'left' : 'joined'}`;

  if (eventType === 'participant_joined') {
    await LiveAttendance.findOneAndUpdate(
      { dedupeKey },
      {
        $setOnInsert: {
          lessonId: lesson._id,
          courseId: lesson.courseId,
          zoomMeetingId: String(participant?.id || ''),
          zoomMeetingUuid: participant?.uuid || '',
          studentId,
          participantEmail: email,
          participantName: name,
          joinTime,
          status: 'joined',
          source: 'webhook',
        },
      },
      { upsert: true }
    );
  } else {
    // participant_left — update the most recent open record for this participant
    const leaveTime = new Date();
    const open = await LiveAttendance.findOne({
      lessonId: lesson._id,
      participantEmail: email || { $exists: true },
      leaveTime: null,
    }).sort({ joinTime: -1 });
    if (open) {
      open.leaveTime = leaveTime;
      open.durationSeconds = Math.max(0, Math.round((leaveTime - new Date(open.joinTime)) / 1000));
      open.status = open.durationSeconds >= 60 ? 'left' : 'partial';
      await open.save();
    } else {
      await LiveAttendance.findOneAndUpdate(
        { dedupeKey },
        {
          $setOnInsert: {
            lessonId: lesson._id,
            courseId: lesson.courseId,
            zoomMeetingId: String(participant?.id || ''),
            zoomMeetingUuid: participant?.uuid || '',
            studentId,
            participantEmail: email,
            participantName: name,
            joinTime,
            leaveTime,
            durationSeconds: 0,
            status: 'left',
            source: 'webhook',
          },
        },
        { upsert: true }
      );
    }
  }
}

/** Reconciliation: pull past-meeting participants for attendance (Pro+ accounts). */
export async function syncAttendanceFromZoom(lessonId) {
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  const live = liveOf(lesson);
  if (!live?.zoomMeetingId) throw new AppError('No Zoom meeting', 404, 'NO_MEETING');
  if (!isZoomConfigured()) throw new AppError('Zoom not configured', 503, 'ZOOM_NOT_CONFIGURED');

  const data = await zoomApi('GET', `/past_meetings/${encodeURIComponent(live.zoomMeetingId)}/participants`);
  const participants = data?.participants || [];
  let upserted = 0;
  for (const p of participants) {
    const email = String(p.user_email || '').trim().toLowerCase();
    const name = String(p.name || '').trim();
    const joinTime = p.join_time ? new Date(p.join_time) : null;
    if (!joinTime) continue;
    let studentId = null;
    if (email) {
      const user = await User.findOne({ email, deletedAt: null }).select('_id').lean();
      if (user) studentId = user._id;
    }
    const bucket = Math.floor(joinTime.getTime() / 60000);
    const dedupeKey = `${lesson._id}:${email || name || 'guest'}:${bucket}:report`;
    await LiveAttendance.findOneAndUpdate(
      { dedupeKey },
      {
        $set: {
          lessonId: lesson._id,
          courseId: lesson.courseId,
          zoomMeetingId: live.zoomMeetingId,
          studentId,
          participantEmail: email,
          participantName: name,
          joinTime,
          leaveTime: p.leave_time ? new Date(p.leave_time) : null,
          durationSeconds: Number(p.duration || 0),
          status: 'left',
          source: 'report',
        },
      },
      { upsert: true }
    );
    upserted++;
  }
  return { upserted };
}
