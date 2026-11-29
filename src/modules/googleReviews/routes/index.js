import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { authorize } from '../../../middleware/authorize.js';
import { ROLE_SLUGS } from '../../../config/security.js';
import { validateRequest } from '../../../middleware/validate.js';
import * as controller from '../controllers/googleReviews.controller.js';
import {
  adminGoogleReviewListQuery,
  googleSettingsBody,
  publicTestimonialQuery,
} from '../validators/googleReviews.validator.js';

export function mountGoogleReviewsRoutes(app, apiPrefix) {
  // Unified public testimonials feed (SkillBee approved reviews + Google reviews).
  app.get(
    `${apiPrefix}/testimonials`,
    validateRequest({ query: publicTestimonialQuery }),
    controller.listPublic
  );

  // Super Admin only — Google Business Profile integration management.
  const admin = Router();
  admin.use(authenticate, authorize(ROLE_SLUGS.SUPER_ADMIN));
  admin.get('/status', controller.getStatus);
  admin.get('/settings', controller.getSettings);
  admin.put('/settings', validateRequest({ body: googleSettingsBody }), controller.updateSettings);
  admin.post('/sync', controller.syncNow);
  admin.get(
    '/',
    validateRequest({ query: adminGoogleReviewListQuery }),
    controller.listAdminReviews
  );
  app.use(`${apiPrefix}/admin/google-reviews`, admin);
}
