import { z } from 'zod';

const statValue = z.coerce.number().int().min(0).max(1000000);

/** PUT /admin/company-statistics — all six counters, non-negative integers. */
export const companyStatisticsPutBody = z
  .object({
    yearsInBusiness: statValue,
    students: statValue,
    placements: statValue,
    lecturers: statValue,
    staff: statValue,
    courses: statValue,
  })
  .strict();
