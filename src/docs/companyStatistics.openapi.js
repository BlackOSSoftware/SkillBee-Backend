const bearer = [{ bearerAuth: [] }];

const statObject = {
  type: 'object',
  properties: {
    yearsInBusiness: { type: 'integer', minimum: 0 },
    students: { type: 'integer', minimum: 0 },
    placements: { type: 'integer', minimum: 0 },
    lecturers: { type: 'integer', minimum: 0 },
    staff: { type: 'integer', minimum: 0 },
    courses: { type: 'integer', minimum: 0 },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

export const companyStatisticsOpenApiTags = [{ name: 'Company Statistics' }];

export const companyStatisticsOpenApiPaths = {
  '/company-statistics': {
    get: {
      tags: ['Company Statistics'],
      summary: 'Public company statistics for the Why SkillBee page',
      responses: { 200: { description: 'Published statistics', content: { 'application/json': { schema: statObject } } } },
    },
  },
  '/admin/company-statistics': {
    get: {
      tags: ['Company Statistics'],
      summary: 'Get company statistics (Super Admin)',
      security: bearer,
      responses: { 200: { description: 'Statistics with audit metadata' } },
    },
    put: {
      tags: ['Company Statistics'],
      summary: 'Update all six company statistics (Super Admin)',
      security: bearer,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['yearsInBusiness', 'students', 'placements', 'lecturers', 'staff', 'courses'],
              properties: {
                yearsInBusiness: { type: 'integer', minimum: 0 },
                students: { type: 'integer', minimum: 0 },
                placements: { type: 'integer', minimum: 0 },
                lecturers: { type: 'integer', minimum: 0 },
                staff: { type: 'integer', minimum: 0 },
                courses: { type: 'integer', minimum: 0 },
              },
            },
          },
        },
      },
      responses: {
        200: { description: 'Updated statistics' },
        400: { description: 'Validation error' },
        403: { description: 'Super Admin only' },
      },
    },
  },
};
