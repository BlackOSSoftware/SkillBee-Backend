import { z } from 'zod';
import { objectId } from '../../courses/validators/common.js';

export const conversationIdParam = z.object({ id: objectId });
export const courseIdParam = z.object({ courseId: objectId });
export const instructorIdParam = z.object({ instructorId: objectId });

export const sendMessageBody = z
  .object({
    content: z.string().trim().min(1).max(4000),
    clientMessageId: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export const messagesQuery = z
  .object({
    before: z.string().trim().max(40).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const staffChatsQuery = z
  .object({
    q: z.string().trim().max(120).optional(),
    status: z.enum(['active', 'closed']).optional(),
    kind: z.enum(['student_instructor', 'student_support', 'general']).optional(),
    courseId: z.string().trim().max(40).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const chatPermissionBody = z
  .object({ chatEnabled: z.boolean() })
  .strict();
