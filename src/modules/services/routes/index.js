import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { requirePermissions } from '../../../middleware/authorize.js';
import { PERMISSIONS } from '../../../config/security.js';
import { validateRequest } from '../../../middleware/validate.js';
import * as controller from '../controllers/services.controller.js';
import {
  categoryCreateBody,
  categoryIdParam,
  categoryPatchBody,
  publicServiceListQuery,
  serviceCreateBody,
  serviceIdParam,
  serviceListQuery,
  servicePatchBody,
  serviceReorderBody,
  serviceSectionsBody,
  serviceSlugParam,
  serviceStatusBody,
  servicesSettingsBody,
} from '../validators/services.validator.js';

export function mountServicesRoutes(app, apiPrefix) {
  // ---------- Public ----------
  app.get(
    `${apiPrefix}/public/services`,
    validateRequest({ query: publicServiceListQuery }),
    controller.listPublicServices
  );
  app.get(
    `${apiPrefix}/public/services/:slug`,
    validateRequest({ params: serviceSlugParam }),
    controller.getPublicService
  );
  app.get(`${apiPrefix}/public/services-navbar`, controller.listNavbarServices);
  app.get(`${apiPrefix}/public/service-categories`, controller.listPublicCategories);
  app.get(`${apiPrefix}/public/services-settings`, controller.getPublicSettings);

  // ---------- Admin ----------
  const admin = Router();
  admin.use(authenticate);

  const canRead = requirePermissions(PERMISSIONS.SERVICES_READ);
  const canCreate = requirePermissions(PERMISSIONS.SERVICES_CREATE);
  const canUpdate = requirePermissions(PERMISSIONS.SERVICES_UPDATE);
  const canDelete = requirePermissions(PERMISSIONS.SERVICES_DELETE);
  const canPublish = requirePermissions(PERMISSIONS.SERVICES_PUBLISH);
  const canSettings = requirePermissions(PERMISSIONS.SERVICES_MANAGE_SETTINGS);

  admin.get('/', canRead, validateRequest({ query: serviceListQuery }), controller.listServices);
  admin.post('/', canCreate, validateRequest({ body: serviceCreateBody }), controller.createService);
  admin.post('/reorder', canUpdate, validateRequest({ body: serviceReorderBody }), controller.reorderServices);

  // Categories (before /:id so 'categories' isn't captured as an id)
  admin.get('/categories/list', canRead, controller.listCategories);
  admin.post('/categories', canCreate, validateRequest({ body: categoryCreateBody }), controller.createCategory);
  admin.patch('/categories/:id', canUpdate, validateRequest({ params: categoryIdParam, body: categoryPatchBody }), controller.updateCategory);
  admin.delete('/categories/:id', canDelete, validateRequest({ params: categoryIdParam }), controller.deleteCategory);

  // Settings (before /:id)
  admin.get('/settings/page', canRead, controller.getSettings);
  admin.patch('/settings/page', canSettings, validateRequest({ body: servicesSettingsBody }), controller.updateSettings);

  admin.get('/:id', canRead, validateRequest({ params: serviceIdParam }), controller.getService);
  admin.patch('/:id', canUpdate, validateRequest({ params: serviceIdParam, body: servicePatchBody }), controller.updateService);
  admin.patch('/:id/sections', canUpdate, validateRequest({ params: serviceIdParam, body: serviceSectionsBody }), controller.updateSections);
  admin.patch('/:id/status', canPublish, validateRequest({ params: serviceIdParam, body: serviceStatusBody }), controller.setStatus);
  admin.post('/:id/duplicate', canCreate, validateRequest({ params: serviceIdParam }), controller.duplicateService);
  admin.delete('/:id', canDelete, validateRequest({ params: serviceIdParam }), controller.deleteService);

  app.use(`${apiPrefix}/admin/services`, admin);
}
