import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../../middleware/authenticate.js';
import { requireAnyPermission } from '../../../middleware/authorize.js';
import { validateRequest } from '../../../middleware/validate.js';
import { PERMISSIONS } from '../../../config/security.js';
import { handleMediaMulterError, mediaBinaryUpload } from '../../media/middleware/upload.middleware.js';
import * as controller from '../controllers/liveMeeting.controller.js';
import {
  courseIdParamSchema,
  lessonIdParamSchema,
  listRecordingsQuerySchema,
  recordingIdParamSchema,
} from '../validators/liveMeeting.validator.js';

const router = Router();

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

router.post(
  '/admin/lessons/:lessonId/recording/upload',
  manage,
  mediaBinaryUpload.single('file'),
  handleMediaMulterError,
  validateRequest({ params: lessonIdParamSchema }),
  controller.uploadRecording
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

router.get('/admin/teams/status', read, controller.teamsStatus);
router.get('/admin/zoom/status', read, controller.teamsStatus);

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

export function mountLiveMeetingStreamRoute(app, apiPrefix) {
  app.get(
    `${apiPrefix}/learning/live-recordings/:recordingId/stream`,
    optionalAuthenticate,
    validateRequest({ params: recordingIdParamSchema }),
    controller.streamRecording
  );
}

export function mountLiveMeetingRoutes(app, apiPrefix) {
  app.use(`${apiPrefix}/learning`, student);
  app.use(`${apiPrefix}`, router);
}

/** Graph subscription validation may arrive before the JSON parser. */
export function mountTeamsWebhookRoute(app, apiPrefix) {
  app.post(`${apiPrefix}/webhooks/teams`, controller.teamsWebhook);
  app.get(`${apiPrefix}/webhooks/teams`, controller.teamsWebhook);
}
