import { asyncHandler } from '../../../utils/asyncHandler.js';
import * as service from '../services/companyStatistics.service.js';

export const getPublic = asyncHandler(async (_req, res) => {
  const data = await service.getPublicCompanyStatistics();
  res.json({ success: true, data });
});

export const getAdmin = asyncHandler(async (_req, res) => {
  const data = await service.getAdminCompanyStatistics();
  res.json({ success: true, data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await service.updateCompanyStatistics(req, req.body);
  res.json({ success: true, data });
});
