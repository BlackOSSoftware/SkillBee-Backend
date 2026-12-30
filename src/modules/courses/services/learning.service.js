import { createReadStream, existsSync, statSync } from 'fs';
import jwt from 'jsonwebtoken';
import { env } from '../../../config/env.js';
import { COURSE_STATUS, USER_STATUS } from '../../../config/security.js';
import { Course } from '../../../models/Course.js';
import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { CourseLesson } from '../../../models/CourseLesson.js';
import { CourseResource } from '../../../models/CourseResource.js';
import { CourseTopic } from '../../../models/CourseTopic.js';
import { AppError } from '../../../utils/AppError.js';
import { buildAbsolutePath } from '../../../integrations/storage/localStorage.service.js';
import { isPlatformAdmin } from './courseAccess.service.js';
import { getPlaybackAuthorization } from './lesson.service.js';

async function resolveAccess(req, course) {
  if (req.user?.status === USER_STATUS.SUSPENDED) {
    throw new AppError('Account is suspended', 403, 'ACCOUNT_SUSPENDED');
  }

  const isStaff =
    isPlatformAdmin(req.role) ||
    (course.instructorIds || []).some((id) => id.toString() === req.user._id.toString());

  const { learningEnrollmentQuery } = await import(
    '../../enrollment/services/enrollmentAccess.service.js'
  );
  const enrollment = await CourseEnrollment.findOne(
    learningEnrollmentQuery(req.user._id, course._id)
  );
  const enrolled = Boolean(enrollment);

  return { isStaff, enrolled, enrollment };
}

function assertLessonAvailable({ lesson, isStaff, enrolled }) {
  if (!isStaff && lesson.status !== 'published') {
    throw new AppError('Lesson is not available', 404, 'LESSON_NOT_FOUND');
  }

  if (!isStaff && !enrolled && !(lesson.isPreview && lesson.status === 'published')) {
    throw new AppError('Enrollment required', 403, 'NOT_ENROLLED');
  }

  if (lesson.scheduledAt && lesson.scheduledAt > new Date() && !isStaff) {
    throw new AppError('Lesson is scheduled for later release', 403, 'SCHEDULED');
  }
}

export async function getLearningCurriculum(req, courseId) {
  const course = await Course.findOne({ _id: courseId, deletedAt: null });
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');
  if (course.status === COURSE_STATUS.ARCHIVED && !isPlatformAdmin(req.role)) {
    throw new AppError('Course is archived', 404, 'COURSE_ARCHIVED');
  }

  const { isStaff, enrolled, enrollment } = await resolveAccess(req, course);
  const now = new Date();

  // Installment gate: lessons beyond the paid fraction are flagged so the
  // client can render a lock + "pay next installment" CTA.
  let paymentLockedIds = null;
  if (enrolled && !isStaff && enrollment) {
    const { installmentPaidShare, getCourseLessonAccessOrder } = await import(
      '../../enrollment/services/enrollmentAccess.service.js'
    );
    const share = installmentPaidShare(enrollment);
    if (share < 1) {
      const order = await getCourseLessonAccessOrder(course._id);
      const unlocked = Math.floor(order.length * share);
      paymentLockedIds = new Set(order.slice(unlocked));
    }
  }

  const topics = await CourseTopic.find({
    courseId: course._id,
    deletedAt: null,
    status: {
      $in: isStaff
        ? ['draft', 'published', 'active', 'archived']
        : ['published', 'active'],
    },
  }).sort({ sortOrder: 1 });

  const result = [];
  for (const topic of topics) {
    const topicLocked =
      !isStaff &&
      topic.availabilityType === 'scheduled' &&
      topic.availableAt &&
      topic.availableAt > now;

    if (topicLocked) {
      result.push({
        id: topic._id.toString(),
        title: topic.title,
        description: topic.description,
        sortOrder: topic.sortOrder,
        locked: true,
        lessons: [],
      });
      continue;
    }

    const lessonFilter = {
      topicId: topic._id,
      deletedAt: null,
    };
    if (!isStaff) {
      lessonFilter.status = 'published';
    }

    const lessons = await CourseLesson.find(lessonFilter).sort({ sortOrder: 1 });
    result.push({
      id: topic._id.toString(),
      title: topic.title,
      description: topic.description,
      sortOrder: topic.sortOrder,
      locked: false,
      lessons: lessons.map((lesson) =>
        lesson.toLearnerObject({
          enrolled,
          isStaff,
          paymentLocked: paymentLockedIds?.has(lesson._id.toString()) ?? false,
        })
      ),
    });
  }

  return {
    course: {
      id: course._id.toString(),
      title: course.title,
      slug: course.slug,
      status: course.status,
    },
    enrolled,
    isStaff,
    topics: result,
  };
}

export async function getLearningLesson(req, lessonId) {
  const lesson = await CourseLesson.findOne({ _id: lessonId, deletedAt: null });
  if (!lesson) throw new AppError('Lesson not found', 404, 'LESSON_NOT_FOUND');

  const course = await Course.findOne({ _id: lesson.courseId, deletedAt: null });
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');

  const { isStaff, enrolled, enrollment } = await resolveAccess(req, course);
  assertLessonAvailable({ lesson, isStaff, enrolled });
  if (enrolled && !isStaff && enrollment) {
    const { assertLessonPaymentAccess } = await import(
      '../../enrollment/services/enrollmentAccess.service.js'
    );
    await assertLessonPaymentAccess({ enrollment, lesson });
  }
  return lesson.toLearnerObject({ enrolled, isStaff });
}

export async function listLearningAttachments(req, lessonId) {
  await getLearningLesson(req, lessonId);
  const rows = await CourseResource.find({
    lessonId,
    deletedAt: null,
    status: 'active',
    visibility: { $ne: 'instructor_only' },
  }).sort({ sortOrder: 1 });

  return rows.map((r) => ({
    id: r._id.toString(),
    title: r.title,
    description: r.description,
    resourceType: r.resourceType,
    originalFileName: r.originalFileName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    visibility: r.visibility,
  }));
}

export async function getLearningPlayback(req, lessonId) {
  return getPlaybackAuthorization(req, lessonId);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SCHEDULE_RANGE_DAYS = 400;

/**
 * Student calendar feed: live sessions across all courses the student is
 * actively enrolled in, within [from, to]. Only sanitized fields are returned —
 * Host URLs never leave the backend, and joinUrl is only
 * included inside the authorized join window (same rule as getStudentLiveSession).
 */
export async function listLearningSchedule(req, { from, to } = {}) {
  const now = new Date();
  const fromDate = from ? new Date(from) : new Date(now.getTime() - 60 * DAY_MS);
  const toDate = to ? new Date(to) : new Date(now.getTime() + 180 * DAY_MS);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new AppError('Invalid schedule date range', 400, 'VALIDATION_ERROR');
  }
  if (toDate.getTime() - fromDate.getTime() > MAX_SCHEDULE_RANGE_DAYS * DAY_MS) {
    throw new AppError('Schedule range too large', 400, 'VALIDATION_ERROR');
  }

  const { learningEnrollmentQuery } = await import(
    '../../enrollment/services/enrollmentAccess.service.js'
  );
  const enrollments = await CourseEnrollment.find(learningEnrollmentQuery(req.user._id))
    .select('courseId')
    .lean();
  const courseIds = [...new Set(enrollments.map((e) => e.courseId.toString()))];
  if (!courseIds.length) return { sessions: [] };

  const courses = await Course.find({
    _id: { $in: courseIds },
    deletedAt: null,
    status: COURSE_STATUS.PUBLISHED,
  })
    .select('title slug')
    .lean();
  const courseById = new Map(courses.map((c) => [c._id.toString(), c]));
  if (!courseById.size) return { sessions: [] };

  const lessons = await CourseLesson.find({
    courseId: { $in: [...courseById.keys()] },
    type: 'live',
    status: 'published',
    deletedAt: null,
    'content.liveSession.startsAt': { $gte: fromDate, $lte: toDate },
  })
    .select('courseId title content.liveSession sortOrder')
    .sort({ 'content.liveSession.startsAt': 1 })
    .lean();

  const { computeJoinState, authorizedJoinUrl } = await import('../../liveMeetings/services/liveMeeting.service.js');
  const { LiveRecording } = await import('../../../models/LiveRecording.js');
  const storedRecordings = await LiveRecording.find({
    lessonId: { $in: lessons.map((lesson) => lesson._id) },
    status: 'available',
    storageKey: { $nin: [null, ''] },
  })
    .select('lessonId')
    .lean();
  const lessonsWithRecording = new Set(storedRecordings.map((rec) => rec.lessonId.toString()));

  const sessions = [];
  for (const lesson of lessons) {
    const course = courseById.get(lesson.courseId.toString());
    if (!course) continue;
    const live = lesson.content?.liveSession;
    if (!live?.startsAt) continue;
    const liveObj = typeof live.toObject === 'function' ? live.toObject() : live;

    const { state, joinOpensAt, joinClosesAt } = computeJoinState(liveObj, now);
    const joinUrl = authorizedJoinUrl(liveObj);
    const canJoin = (state === 'joinable' || state === 'live') && Boolean(joinUrl);
    const recordingStatus = lessonsWithRecording.has(lesson._id.toString())
      ? 'available'
      : liveObj.recordingStatus || 'not_started';

    sessions.push({
      id: lesson._id.toString(),
      courseId: course._id.toString(),
      courseTitle: course.title,
      courseSlug: course.slug,
      title: lesson.title,
      dayNumber: liveObj.dayNumber ?? null,
      startsAt: liveObj.startsAt,
      endsAt: liveObj.endsAt || null,
      timezone: liveObj.timezone || 'Asia/Kolkata',
      durationMinutes: liveObj.durationMinutes ?? null,
      state,
      joinOpensAt,
      joinClosesAt,
      canJoin,
      joinUrl: canJoin ? joinUrl : null,
      recordingStatus,
    });
  }

  return { sessions };
}

/**
 * Stream protected uploaded video with HTTP Range support.
 * Requires ?token=playbackToken from /video/playback.
 */
export async function streamLearningVideo(req, res, lessonId) {
  const token = req.query.token || req.headers['x-playback-token'];
  if (!token) throw new AppError('Playback token required', 401, 'PLAYBACK_TOKEN_REQUIRED');

  let payload;
  try {
    payload = jwt.verify(token, env.PLAYBACK_TOKEN_SECRET);
  } catch {
    throw new AppError('Invalid or expired playback token', 401, 'PLAYBACK_TOKEN_INVALID');
  }

  if (payload.type !== 'playback' || payload.lessonId !== lessonId) {
    throw new AppError('Playback token mismatch', 403, 'PLAYBACK_TOKEN_MISMATCH');
  }

  // The signed playback token is the capability: it was only issued after
  // enrollment/preview checks at /video/playback. When a session cookie is
  // also present (optionalAuthenticate), enforce that it belongs to the same
  // user the token was minted for.
  if (req.user && payload.sub !== req.user._id.toString()) {
    throw new AppError('Playback token user mismatch', 403, 'PLAYBACK_TOKEN_MISMATCH');
  }

  const absolutePath = buildAbsolutePath(payload.storageKey);
  if (!existsSync(absolutePath)) {
    throw new AppError('Video file not found', 404, 'VIDEO_FILE_MISSING');
  }

  const stat = statSync(absolutePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  const mimeType = 'video/mp4';

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Cache-Control', 'private, no-store');
  // Helmet defaults CORP to same-origin, which blocks cross-origin <video>
  // (no-cors) requests with ERR_BLOCKED_BY_RESPONSE.NotSameOrigin. The signed
  // playback token is the authorization capability, so allow cross-origin
  // embedding for this route only — do not weaken Helmet globally.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (match[1] === '' && match[2] === '')) {
      throw new AppError('Invalid Range header', 416, 'INVALID_RANGE');
    }
    let start;
    let end;
    if (match[1] === '' && match[2] !== '') {
      // Suffix range: bytes=-N → the last N bytes of the file.
      const suffix = Number(match[2]);
      start = Math.max(fileSize - suffix, 0);
      end = fileSize - 1;
    } else {
      start = match[1] ? Number(match[1]) : 0;
      end = match[2] ? Number(match[2]) : fileSize - 1;
    }
    if (start >= fileSize || end >= fileSize || start > end) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      throw new AppError('Requested range not satisfiable', 416, 'INVALID_RANGE');
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', end - start + 1);
    createReadStream(absolutePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', fileSize);
  createReadStream(absolutePath).pipe(res);
}
