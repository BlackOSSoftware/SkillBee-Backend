import { z } from 'zod';
import { objectId } from '../../courses/validators/common.js';

export const lessonIdParamSchema = z.object({ lessonId: objectId });
export const courseIdParamSchema = z.object({ courseId: objectId });
export const recordingIdParamSchema = z.object({ recordingId: objectId });

export const listCourseMeetingsQuerySchema = z.object({
  courseId: objectId.optional(),
});

export const listRecordingsQuerySchema = z.object({
  courseId: objectId.optional(),
  lessonId: objectId.optional(),
});
