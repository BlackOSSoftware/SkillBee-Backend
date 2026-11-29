import { z } from 'zod';

export const googleSettingsBody = z
  .object({
    accountId: z.string().trim().max(200).optional(),
    locationId: z.string().trim().max(200).optional(),
  })
  .strict();

export const adminGoogleReviewListQuery = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: z.string().max(200).optional(),
  isDeleted: z.enum(['true', 'false']).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

export const publicTestimonialQuery = z.object({
  source: z.enum(['all', 'google', 'skillbee']).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(50).optional(),
});
