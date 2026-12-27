import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import jwt from 'jsonwebtoken';
import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';
import { Course } from '../../../models/Course.js';
import { CourseLesson, RECORDING_STATUS } from '../../../models/CourseLesson.js';
import { LiveRecording, LIVE_RECORDING_STATUS } from '../../../models/LiveRecording.js';
import { LiveAttendance } from '../../../models/LiveAttendance.js';
import { User } from '../../../models/User.js';
import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { notifyUser } from '../../notifications/services/notification.service.js';
import { getUploadRoot, resolveInsideRoot } from '../../media/utils/storagePath.js';
import {
  isTeamsConfigured,
  listRecordings as listTeamsRecordings,
  downloadRecordingContent,
  listAttendanceReports,
  getAttendanceReport,
} from './teams.service.js';
import { loadMeetingRecipients } from './liveMeeting.service.js';

function liveOf(lesson) {
  const live = lesson?.content?.liveSession;
  return live ? (typeof live.toObject === 'function' ? live.toObject() : live) : null;
}

function recordingStorageKey(lessonId, recordingId) {
  const date = new Date().toISOString().slice(0, 10);
  return path.posix.join('videos', 'originals', 'live-recordings', date, `${lessonId}-${recordingId}.mp4`);
}

async function storeRecordingStream(response, storageKey, maxBytes) {
  const absolute = resolveInsideRoot(getUploadRoot(), storageKey);
  await fs.promises.mkdir(path.dirname(absolute), { recursive: true });
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength && contentLength > maxBytes) {
    throw new AppError('Recording exceeds configured size limit', 413, 'RECORDING_TOO_LARGE');
  }

  const source = response.body;
  if (!source) throw new AppError('Recording content stream missing', 502, 'RECORDING_DOWNLOAD_FAILED');
  const nodeStream = typeof source.getReader === 'function' ? Readable.fromWeb(source) : source;

  let sizeBytes = 0;
  nodeStream.on('data', (chunk) => {
    sizeBytes += chunk.length;
    if (sizeBytes > maxBytes) nodeStream.destroy(new AppError('Recording exceeds configured size limit', 413, 'RECORDING_TOO_LARGE'));
  });

  await pipeline(nodeStream, fs.createWriteStream(absolute));
  return { absolute, sizeBytes: sizeBytes || contentLength || 0 };
}

export async function syncRecordingForLesson(lesson) {
  if (!env.TEAMS_RECORDING_SYNC_ENABLED) return { skipped: 'recording_sync_disabled' };
  const live = liveOf(lesson);
  if (!live?.meetingId || !live?.teamsOrganizerId) return { skipped: 'no_meeting' };
  if (!isTeamsConfigured()) return { skipped: 'teams_not_configured' };

  let recordings;
  try {
    recordings = await listTeamsRecordings(live.teamsOrganizerId, live.meetingId);
  } catch (err) {
    if (err.graphStatus === 404) return { skipped: 'not_found' };
    throw err;
  }

  if (!recordings.length) return { skipped: 'recording_not_ready' };

  const recording = recordings[0];
  const providerRecordingId = String(recording.id || '');
  if (!providerRecordingId) return { skipped: 'recording_not_ready' };

  const existing = await LiveRecording.findOne({ lessonId: lesson._id, providerRecordingId });
  if (existing?.status === LIVE_RECORDING_STATUS.AVAILABLE && existing.storageKey) {
    if (lesson.content.liveSession.recordingStatus !== RECORDING_STATUS.AVAILABLE) {
      lesson.content.liveSession.recordingStatus = RECORDING_STATUS.AVAILABLE;
      lesson.content.liveSession.recordingAvailableAt =
        lesson.content.liveSession.recordingAvailableAt || existing.availableAt || new Date();
      await lesson.save();
    }
    return { status: 'available', skipped: 'already_stored', recordingId: existing._id.toString() };
  }

  lesson.content.liveSession.recordingStatus = RECORDING_STATUS.PROCESSING;
  await lesson.save();

  const maxBytes = env.TEAMS_RECORDING_MAX_SIZE_MB * 1024 * 1024;
  const storageKey = recordingStorageKey(lesson._id.toString(), providerRecordingId);
  const rec = await LiveRecording.findOneAndUpdate(
    { lessonId: lesson._id, zoomMeetingUuid: `teams:${providerRecordingId}` },
    {
      $set: {
        courseId: lesson.courseId,
        provider: 'teams',
        meetingId: live.meetingId,
        providerRecordingId,
        zoomMeetingId: '',
        zoomMeetingUuid: `teams:${providerRecordingId}`,
        status: LIVE_RECORDING_STATUS.PROCESSING,
        uploadStatus: 'uploading',
        lastSyncedAt: new Date(),
        lastError: null,
      },
    },
    { upsert: true, new: true }
  );

  try {
    const response = await downloadRecordingContent(live.teamsOrganizerId, live.meetingId, providerRecordingId);
    const stored = await storeRecordingStream(response, storageKey, maxBytes);
    rec.storageProvider = env.TEAMS_RECORDING_STORAGE_PROVIDER || 'local';
    rec.storageKey = storageKey;
    rec.mimeType = 'video/mp4';
    rec.totalSizeBytes = stored.sizeBytes;
    rec.uploadStatus = 'stored';
    rec.status = LIVE_RECORDING_STATUS.AVAILABLE;
    rec.availableAt = new Date();
    rec.durationSeconds = recording.endDateTime && recording.createdDateTime
      ? Math.max(0, Math.round((new Date(recording.endDateTime) - new Date(recording.createdDateTime)) / 1000))
      : rec.durationSeconds;
    await rec.save();
  } catch (err) {
    rec.status = LIVE_RECORDING_STATUS.FAILED;
    rec.uploadStatus = 'failed';
    rec.lastError = String(err.message || err).slice(0, 2000);
    await rec.save();
    lesson.content.liveSession.recordingStatus = RECORDING_STATUS.FAILED;
    await lesson.save();
    throw err;
  }

  lesson.content.liveSession.recordingStatus = RECORDING_STATUS.AVAILABLE;
  lesson.content.liveSession.recordingAvailableAt = lesson.content.liveSession.recordingAvailableAt || new Date();
  await lesson.save();

  if (!rec.notifiedAt) {
    await notifyRecordingReady(lesson, rec);
    rec.notifiedAt = new Date();
    await rec.save();
  }

  return { status: 'available', recordingId: rec._id.toString() };
}

async function notifyRecordingReady(lesson, rec) {
  const live = liveOf(lesson);
  const { course, recipients } = await loadMeetingRecipients(lesson.courseId);
  if (!course || !recipients.length) return;
  const dayLabel = live?.dayNumber ? `Day ${live.dayNumber} — ` : '';
  for (const recipientId of recipients) {
    try {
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

function playbackBaseUrl() {
  const configured = (env.PUBLIC_API_BASE_URL || env.BACKEND_PUBLIC_URL || `http://localhost:${env.PORT}`).replace(/\/$/, '');
  const prefix = env.API_PREFIX.startsWith('/') ? env.API_PREFIX : `/${env.API_PREFIX}`;
  return configured.endsWith(prefix) ? configured : `${configured}${prefix}`;
}

async function assertRecordingAccess(req, rec) {
  const lesson = await CourseLesson.findOne({ _id: rec.lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  const course = await Course.findOne({ _id: rec.courseId, deletedAt: null });
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');

  const isAdmin = ['super_admin', 'admin'].includes(req.role?.slug);
  const isInstructor = (course.instructorIds || []).some((id) => id.toString() === req.user._id.toString());
  if (!isAdmin && !isInstructor) {
    const { assertStudentCanAccessLesson } = await import('../../enrollment/services/enrollmentAccess.service.js');
    const { enrollment } = await assertStudentCanAccessLesson(req, rec.lessonId);
    if (!enrollment || !['active', 'completed'].includes(enrollment.status)) {
      throw new AppError('Enrollment required', 403, 'NOT_ENROLLED');
    }
  }
  return { lesson, course };
}

export async function getRecordingPlayback(req, recordingId) {
  const rec = await LiveRecording.findOne({ _id: recordingId }).lean();
  if (!rec || rec.status !== LIVE_RECORDING_STATUS.AVAILABLE) {
    throw new AppError('Recording not available', 404, 'RECORDING_NOT_AVAILABLE');
  }
  const { lesson } = await assertRecordingAccess(req, rec);

  if (!rec.storageKey) {
    throw new AppError('Recording file is not stored in SkillBee storage', 404, 'RECORDING_FILE_MISSING');
  }

  const token = jwt.sign(
    { type: 'live-recording', recordingId: rec._id.toString(), sub: req.user._id.toString(), storageKey: rec.storageKey },
    env.PLAYBACK_TOKEN_SECRET,
    { expiresIn: env.PLAYBACK_TOKEN_EXPIRES_IN }
  );

  return {
    recordingId: rec._id.toString(),
    lessonId: rec.lessonId.toString(),
    title: lesson.title,
    playbackUrl: `${playbackBaseUrl()}/learning/live-recordings/${rec._id.toString()}/stream?token=${encodeURIComponent(token)}`,
    expiresNote: 'URL is short-lived — request again if playback fails',
    durationSeconds: rec.durationSeconds,
    fileType: 'MP4',
  };
}

export async function streamRecording(req, res, recordingId) {
  const token = req.query.token || req.headers['x-playback-token'];
  if (!token) throw new AppError('Playback token required', 401, 'PLAYBACK_TOKEN_REQUIRED');

  let payload;
  try {
    payload = jwt.verify(token, env.PLAYBACK_TOKEN_SECRET);
  } catch {
    throw new AppError('Invalid or expired playback token', 401, 'PLAYBACK_TOKEN_INVALID');
  }
  if (payload.type !== 'live-recording' || payload.recordingId !== recordingId) {
    throw new AppError('Playback token mismatch', 403, 'PLAYBACK_TOKEN_MISMATCH');
  }
  if (req.user && payload.sub !== req.user._id.toString()) {
    throw new AppError('Playback token user mismatch', 403, 'PLAYBACK_TOKEN_MISMATCH');
  }

  const absolutePath = resolveInsideRoot(getUploadRoot(), payload.storageKey);
  if (!fs.existsSync(absolutePath)) {
    throw new AppError('Recording file not found', 404, 'RECORDING_FILE_MISSING');
  }

  const stat = fs.statSync(absolutePath);
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) throw new AppError('Invalid Range header', 416, 'INVALID_RANGE');
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : stat.size - 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', end - start + 1);
    fs.createReadStream(absolutePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', stat.size);
  fs.createReadStream(absolutePath).pipe(res);
}

function manualRecordingKey(lessonId) {
  return `manual:${lessonId}`;
}

function isMp4Upload(file) {
  const name = String(file?.originalname || '').toLowerCase();
  const mime = String(file?.mimetype || '').toLowerCase();
  return name.endsWith('.mp4') && (mime === 'video/mp4' || mime === 'application/mp4' || mime === 'application/octet-stream' || mime === '');
}

export async function uploadManualRecording(req, lessonId, file) {
  const { getAdminLiveSession } = await import('./liveMeeting.service.js');
  await getAdminLiveSession(req, lessonId);

  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  if (lesson.type !== 'live') throw new AppError('Not a live lesson', 400, 'NOT_LIVE_LESSON');
  if (!file?.path) throw new AppError('Recording file is required', 400, 'RECORDING_FILE_REQUIRED');
  if (!isMp4Upload(file)) throw new AppError('Upload an MP4 recording', 400, 'RECORDING_TYPE_INVALID');

  const maxBytes = env.TEAMS_RECORDING_MAX_SIZE_MB * 1024 * 1024;
  const stat = await fs.promises.stat(file.path);
  if (stat.size <= 0) throw new AppError('Recording file is empty', 400, 'RECORDING_FILE_EMPTY');
  if (stat.size > maxBytes) throw new AppError('Recording exceeds configured size limit', 413, 'RECORDING_TOO_LARGE');

  const header = Buffer.alloc(12);
  const handle = await fs.promises.open(file.path, 'r');
  try {
    await handle.read(header, 0, 12, 0);
  } finally {
    await handle.close();
  }
  if (header.subarray(4, 8).toString('ascii') !== 'ftyp') {
    throw new AppError('Upload a valid MP4 recording', 400, 'RECORDING_TYPE_INVALID');
  }

  const live = liveOf(lesson) || {};
  const providerRecordingId = manualRecordingKey(lesson._id.toString());
  const storageKey = path.posix.join(
    'videos',
    'originals',
    'live-recordings',
    new Date().toISOString().slice(0, 10),
    `${lesson._id.toString()}-manual-${Date.now()}.mp4`
  );
  const absolute = resolveInsideRoot(getUploadRoot(), storageKey);
  await fs.promises.mkdir(path.dirname(absolute), { recursive: true });
  await fs.promises.copyFile(file.path, absolute);
  await fs.promises.unlink(file.path).catch(() => undefined);

  const previous = await LiveRecording.findOne({
    lessonId: lesson._id,
    zoomMeetingUuid: providerRecordingId,
  });
  const previousKey = previous?.storageKey || '';

  const rec = await LiveRecording.findOneAndUpdate(
    { lessonId: lesson._id, zoomMeetingUuid: providerRecordingId },
    {
      $set: {
        courseId: lesson.courseId,
        provider: 'manual',
        meetingId: live.meetingId || '',
        providerRecordingId,
        zoomMeetingId: '',
        zoomMeetingUuid: providerRecordingId,
        storageProvider: env.TEAMS_RECORDING_STORAGE_PROVIDER || 'local',
        storageKey,
        mimeType: 'video/mp4',
        totalSizeBytes: stat.size,
        uploadStatus: 'stored',
        status: LIVE_RECORDING_STATUS.AVAILABLE,
        availableAt: new Date(),
        lastSyncedAt: new Date(),
        lastError: null,
        notifiedAt: null,
      },
    },
    { upsert: true, new: true }
  );

  if (previousKey && previousKey !== storageKey) {
    const oldPath = resolveInsideRoot(getUploadRoot(), previousKey);
    await fs.promises.unlink(oldPath).catch(() => undefined);
  }

  lesson.content.liveSession = lesson.content.liveSession || {};
  lesson.content.liveSession.recordingStatus = RECORDING_STATUS.AVAILABLE;
  lesson.content.liveSession.recordingAvailableAt = new Date();
  await lesson.save();

  await notifyRecordingReady(lesson, rec);
  rec.notifiedAt = new Date();
  await rec.save();

  return {
    id: rec._id.toString(),
    lessonId: lesson._id.toString(),
    courseId: lesson.courseId.toString(),
    status: rec.status,
    durationSeconds: rec.durationSeconds,
    totalSizeBytes: rec.totalSizeBytes,
    availableAt: rec.availableAt,
    createdAt: rec.createdAt,
  };
}

export async function listRecordings(req, { courseId, lessonId } = {}) {
  const filter = {};
  if (courseId) filter.courseId = courseId;
  if (lessonId) filter.lessonId = lessonId;
  const rows = await LiveRecording.find(filter).sort({ availableAt: -1, createdAt: -1 }).limit(200).lean();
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

export async function syncAttendanceForLesson(lessonId) {
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');
  const { ensureLessonMeetingId } = await import('./liveMeeting.service.js');
  await ensureLessonMeetingId(lesson);
  const live = liveOf(lesson);
  if (!live?.meetingId || !live?.teamsOrganizerId) throw new AppError('No Teams meeting', 404, 'NO_MEETING');
  if (!isTeamsConfigured()) throw new AppError('Microsoft Teams is not configured', 503, 'TEAMS_NOT_CONFIGURED');

  const reports = await listAttendanceReports(live.teamsOrganizerId, live.meetingId);
  let upserted = 0;
  for (const report of reports) {
    const detail = await getAttendanceReport(live.teamsOrganizerId, live.meetingId, report.id);
    const records = detail?.attendanceRecords || [];
    for (const record of records) {
      const email = String(record.emailAddress || record.identity?.user?.email || '').trim().toLowerCase();
      const name = String(record.identity?.displayName || '').trim();
      let studentId = null;
      if (email) {
        const user = await User.findOne({ email, deletedAt: null }).select('_id').lean();
        if (user) {
          const enrollment = await CourseEnrollment.findOne({
            courseId: lesson.courseId,
            studentId: user._id,
            deletedAt: null,
            status: { $in: ['active', 'completed'] },
          }).select('_id').lean();
          if (enrollment) studentId = user._id;
        }
      }
      const intervals = record.attendanceIntervals?.length
        ? record.attendanceIntervals
        : [{ joinDateTime: record.joinDateTime, leaveDateTime: record.leaveDateTime, durationInSeconds: record.totalAttendanceInSeconds }];
      for (const interval of intervals) {
        const joinTime = interval.joinDateTime ? new Date(interval.joinDateTime) : null;
        if (!joinTime) continue;
        const leaveTime = interval.leaveDateTime ? new Date(interval.leaveDateTime) : null;
        const durationSeconds = Number(interval.durationInSeconds || (leaveTime ? Math.round((leaveTime - joinTime) / 1000) : 0));
        const dedupeKey = `${lesson._id}:${email || name || 'guest'}:${joinTime.toISOString()}:teams`;
        await LiveAttendance.findOneAndUpdate(
          { dedupeKey },
          {
            $set: {
              lessonId: lesson._id,
              courseId: lesson.courseId,
              provider: 'teams',
              meetingId: live.meetingId,
              studentId,
              participantEmail: email,
              participantName: name,
              joinTime,
              leaveTime,
              durationSeconds,
              status: leaveTime ? (durationSeconds >= 60 ? 'left' : 'partial') : 'joined',
              source: 'report',
            },
          },
          { upsert: true }
        );
        upserted++;
      }
    }
  }
  return { upserted };
}
