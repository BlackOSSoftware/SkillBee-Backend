const bearer = [{ bearerAuth: [] }];

const reviewObject = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    source: { type: 'string', enum: ['GOOGLE', 'SKILLBEE'] },
    authorName: { type: 'string' },
    authorProfileImage: { type: 'string', nullable: true },
    authorProfileUrl: { type: 'string', nullable: true },
    reviewText: { type: 'string' },
    rating: { type: 'number', nullable: true },
    publishedAt: { type: 'string', format: 'date-time' },
    googleMapsReviewUrl: { type: 'string', nullable: true },
    sourceAttribution: { type: 'string' },
  },
};

export const googleReviewsOpenApiTags = [{ name: 'Google Reviews' }, { name: 'Testimonials' }];

export const googleReviewsOpenApiPaths = {
  '/testimonials': {
    get: {
      tags: ['Testimonials'],
      summary: 'Unified public testimonials feed (SkillBee + Google reviews)',
      parameters: [
        { name: 'source', in: 'query', schema: { type: 'string', enum: ['all', 'google', 'skillbee'] } },
        { name: 'page', in: 'query', schema: { type: 'integer' } },
        { name: 'limit', in: 'query', schema: { type: 'integer' } },
      ],
      responses: { 200: { description: 'Paginated reviews with summary' } },
    },
  },
  '/admin/google-reviews/status': {
    get: {
      tags: ['Google Reviews'],
      summary: 'Google integration status (Super Admin)',
      security: bearer,
      responses: { 200: { description: 'Status' } },
    },
  },
  '/admin/google-reviews/settings': {
    get: {
      tags: ['Google Reviews'],
      summary: 'Get Google integration settings (Super Admin)',
      security: bearer,
      responses: { 200: { description: 'Settings' } },
    },
    put: {
      tags: ['Google Reviews'],
      summary: 'Update Google accountId/locationId (Super Admin)',
      security: bearer,
      responses: { 200: { description: 'Updated' }, 400: { description: 'Validation error' } },
    },
  },
  '/admin/google-reviews/sync': {
    post: {
      tags: ['Google Reviews'],
      summary: 'Trigger Google reviews sync now (Super Admin)',
      security: bearer,
      responses: {
        200: { description: 'Sync result' },
        400: { description: 'Not configured' },
        502: { description: 'Google API error' },
      },
    },
  },
  '/admin/google-reviews': {
    get: {
      tags: ['Google Reviews'],
      summary: 'List synced Google reviews (Super Admin)',
      security: bearer,
      parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer' } },
        { name: 'limit', in: 'query', schema: { type: 'integer' } },
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'isDeleted', in: 'query', schema: { type: 'string' } },
      ],
      responses: { 200: { description: 'Paginated reviews', content: { 'application/json': { schema: reviewObject } } } },
    },
  },
};
