import { Router } from 'express';
import express from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { requireAnyPermission } from '../../../middleware/authorize.js';
import { validateRequest } from '../../../middleware/validate.js';
import { PERMISSIONS } from '../../../config/security.js';
import * as controller from '../controllers/liveMeeting.controller.js';
import {
  courseIdParamSchema,
  lessonIdParamSchema,
  listCourseMeetingsQuerySchema,
  listRecordingsQuerySchema,
  recordingIdParamSchema,
} from '../validators/liveMeeting.validator.js';

const router = Router();

// authenticate only — per-route permission checks below.
router.use(authenticate);

const manage = requireAnyPermission(
  PERMISSIONS.COURSES_UPDATE,
  PERMISSIONS.COURSES_CURRICULUM_MANAGE,
  PERMISSIONS.INSTRUCTOR_COURSES_UPDATE,
  PERMISSIONS.INSTRUCTOR_CURRICULUM_MANAGE
);
const read = requireAnyPermission(
  PERMISSIONS.COURSES_READ,
  PERMISSIONS.COURSES_CURRICULUM_READ,
  PERMISSIONS.COURSES_LESSONS_READ,
  PERMISSIONS.INSTRUCTOR_COURSES_READ,
  PERMISSIONS.INSTRUCTOR_CURRICULUM_MANAGE
);

// ---- Admin / instructor ----
router.get(
  '/admin/courses/:courseId/live-sessions',
  read,
  validateRequest({ params: courseIdParamSchema }),
  controller.listCourseSessions
);

router.get(
  '/admin/lessons/:lessonId/live-session',
  read,
  validateRequest({ params: lessonIdParamSchema }),
  controller.getAdminSession
);

router.post(
  '/admin/lessons/:lessonId/live-session/start',
  manage,
  validateRequest({ params: lessonIdParamSchema }),
  controller.startSession
);

router.post(
  '/admin/lessons/:lessonId/live-session/cancel',
  manage,
  validateRequest({ params: lessonIdParamSchema }),
  controller.cancelSession
);

router.post(
  '/admin/lessons/:lessonId/live-session/create-now',
  manage,
  validateRequest({ params: lessonIdParamSchema }),
  controller.createSessionNow
);

router.get(
  '/admin/lessons/:lessonId/attendance',
  read,
  validateRequest({ params: lessonIdParamSchema }),
  controller.listAttendance
);

router.post(
  '/admin/lessons/:lessonId/attendance/sync',
  manage,
  validateRequest({ params: lessonIdParamSchema }),
  controller.syncAttendance
);

router.get(
  '/admin/live-recordings',
  read,
  validateRequest({ query: listRecordingsQuerySchema }),
  controller.listRecordings
);

router.get(
  '/admin/live-recordings/:recordingId/playback',
  read,
  validateRequest({ params: recordingIdParamSchema }),
  controller.getRecordingPlayback
);

router.get('/admin/zoom/status', read, controller.zoomStatus);

// ---- Student (learning) ----
const student = Router();
student.use(authenticate);
student.get(
  '/lessons/:lessonId/live-session',
  validateRequest({ params: lessonIdParamSchema }),
  controller.getMyLiveSession
);
student.get(
  '/live-recordings/:recordingId/playback',
  validateRequest({ params: recordingIdParamSchema }),
  controller.getRecordingPlayback
);

export function mountLiveMeetingRoutes(app, apiPrefix) {
  app.use(`${apiPrefix}/learning`, student);
  app.use(`${apiPrefix}`, router);
}

/** Call BEFORE express.json() — Zoom signs the raw body. */
export function mountZoomWebhookRoute(app, apiPrefix) {
  app.post(
    `${apiPrefix}/webhooks/zoom`,
    express.raw({ type: '*/*' }),
    (req, _res, next) => {
      req.rawBody = req.body;
      next();
    },
    controller.zoomWebhook
  );
}
