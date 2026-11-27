import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../../middleware/authenticate.js';
import { requireAdminAccess } from '../../../middleware/authorize.js';
import { validateRequest } from '../../../middleware/validate.js';
import { objectId } from '../../courses/validators/common.js';
import * as service from '../services/announcement.service.js';
import {
  announcementCreateBody,
  announcementListQuery,
  announcementUpdateBody,
} from '../validators/announcement.validator.js';

export function mountAnnouncementRoutes(app, apiPrefix) {
  const pub = Router();
  pub.get('/', async (req, res, next) => {
    try {
      const data = await service.listPublicAnnouncements();
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });
  app.use(`${apiPrefix}/public/announcements`, pub);

  const admin = Router();
  admin.use(authenticate, requireAdminAccess());

  admin.get('/', validateRequest({ query: announcementListQuery }), async (req, res, next) => {
    try {
      const result = await service.listAdminAnnouncements(req.query);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  admin.post('/', validateRequest({ body: announcementCreateBody }), async (req, res, next) => {
    try {
      const data = await service.createAnnouncement(req, req.body);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  admin.get('/:id', validateRequest({ params: z.object({ id: objectId }) }), async (req, res, next) => {
    try {
      const data = await service.getAdminAnnouncement(req.params.id);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  admin.patch(
    '/:id',
    validateRequest({ params: z.object({ id: objectId }), body: announcementUpdateBody }),
    async (req, res, next) => {
      try {
        const data = await service.updateAnnouncement(req, req.params.id, req.body);
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  admin.delete('/:id', validateRequest({ params: z.object({ id: objectId }) }), async (req, res, next) => {
    try {
      const data = await service.deleteAnnouncement(req, req.params.id);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  app.use(`${apiPrefix}/admin/announcements`, admin);
}
