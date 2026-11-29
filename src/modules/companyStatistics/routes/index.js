import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { authorize } from '../../../middleware/authorize.js';
import { ROLE_SLUGS } from '../../../config/security.js';
import { validateRequest } from '../../../middleware/validate.js';
import * as controller from '../controllers/companyStatistics.controller.js';
import { companyStatisticsPutBody } from '../validators/companyStatistics.validator.js';

export function mountCompanyStatisticsRoutes(app, apiPrefix) {
  // Public read for the Why SkillBee page.
  app.get(`${apiPrefix}/company-statistics`, controller.getPublic);

  // Super Admin only — company-wide public numbers.
  const admin = Router();
  admin.use(authenticate, authorize(ROLE_SLUGS.SUPER_ADMIN));
  admin.get('/', controller.getAdmin);
  admin.put('/', validateRequest({ body: companyStatisticsPutBody }), controller.update);
  app.use(`${apiPrefix}/admin/company-statistics`, admin);
}
