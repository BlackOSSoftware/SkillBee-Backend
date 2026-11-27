import { z } from 'zod';

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Must start with http:// or https://')
  .optional();

export const announcementCreateBody = z
  .object({
    title: z.string().trim().max(200).optional(),
    message: z.string().trim().min(3).max(500),
    link: optionalUrl,
    isActive: z.boolean().optional(),
  })
  .strict();

export const announcementUpdateBody = announcementCreateBody.partial().strict();

export const announcementListQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    search: z.string().trim().max(200).optional(),
  })
  .strict();

