import { asyncHandler } from '../../../utils/asyncHandler.js';
import * as service from '../services/googleReviews.service.js';

export const getStatus = asyncHandler(async (_req, res) => {
  const data = await service.getIntegrationStatus();
  res.json({ success: true, data });
});

export const getSettings = asyncHandler(async (_req, res) => {
  const data = await service.getIntegrationStatus();
  res.json({ success: true, data });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const data = await service.updateIntegrationSettings(req.body, req.user._id);
  res.json({ success: true, data });
});

export const syncNow = asyncHandler(async (req, res) => {
  const data = await service.syncGoogleReviews(req);
  res.json({ success: true, data });
});

export const listAdminReviews = asyncHandler(async (req, res) => {
  const result = await service.listAdminGoogleReviews(req.query);
  res.json({
    success: true,
    data: { reviews: result.reviews },
    pagination: result.pagination,
  });
});

export const listPublic = asyncHandler(async (req, res) => {
  const data = await service.listPublicTestimonials(req.query);
  res.json({ success: true, data });
});
