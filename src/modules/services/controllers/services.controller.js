import { asyncHandler } from '../../../utils/asyncHandler.js';
import * as service from '../services/service.service.js';

// ---------- Public ----------

export const listPublicServices = asyncHandler(async (req, res) => {
  const result = await service.listPublicServices(req.query);
  res.json({ success: true, data: { services: result.services }, pagination: result.pagination });
});

export const getPublicService = asyncHandler(async (req, res) => {
  const data = await service.getPublicServiceBySlug(req.params.slug);
  if (!data) {
    res.status(404).json({
      success: false,
      error: { code: 'SERVICE_NOT_FOUND', message: 'Service not found' },
    });
    return;
  }
  res.json({ success: true, data });
});

export const listNavbarServices = asyncHandler(async (_req, res) => {
  const data = await service.listNavbarServices();
  res.json({ success: true, data: { services: data } });
});

export const listPublicCategories = asyncHandler(async (_req, res) => {
  const data = await service.listPublicCategories();
  res.json({ success: true, data: { categories: data } });
});

export const getPublicSettings = asyncHandler(async (_req, res) => {
  const data = await service.getPublicServicesSettings();
  res.json({ success: true, data });
});

// ---------- Admin: services ----------

export const listServices = asyncHandler(async (req, res) => {
  const result = await service.listAdminServices(req.query);
  res.json({ success: true, data: { services: result.services, stats: result.stats }, pagination: result.pagination });
});

export const getService = asyncHandler(async (req, res) => {
  const data = await service.getAdminService(req.params.id);
  res.json({ success: true, data });
});

export const createService = asyncHandler(async (req, res) => {
  const data = await service.createService(req, req.body);
  res.status(201).json({ success: true, data });
});

export const updateService = asyncHandler(async (req, res) => {
  const data = await service.updateService(req, req.params.id, req.body);
  res.json({ success: true, data });
});

export const updateSections = asyncHandler(async (req, res) => {
  const data = await service.updateServiceSections(req, req.params.id, req.body.sections);
  res.json({ success: true, data });
});

export const setStatus = asyncHandler(async (req, res) => {
  const data = await service.setServiceStatus(req, req.params.id, req.body.status);
  res.json({ success: true, data });
});

export const duplicateService = asyncHandler(async (req, res) => {
  const data = await service.duplicateService(req, req.params.id);
  res.status(201).json({ success: true, data });
});

export const deleteService = asyncHandler(async (req, res) => {
  const data = await service.deleteService(req, req.params.id);
  res.json({ success: true, data });
});

export const reorderServices = asyncHandler(async (req, res) => {
  const data = await service.reorderServices(req.body.items);
  res.json({ success: true, data });
});

// ---------- Admin: categories ----------

export const listCategories = asyncHandler(async (_req, res) => {
  const data = await service.listAdminCategories();
  res.json({ success: true, data: { categories: data } });
});

export const createCategory = asyncHandler(async (req, res) => {
  const data = await service.createCategory(req.body);
  res.status(201).json({ success: true, data });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const data = await service.updateCategory(req.params.id, req.body);
  res.json({ success: true, data });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const data = await service.deleteCategory(req.params.id);
  res.json({ success: true, data });
});

// ---------- Admin: settings ----------

export const getSettings = asyncHandler(async (_req, res) => {
  const data = await service.getAdminSettings();
  res.json({ success: true, data });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const data = await service.updateSettings(req, req.body);
  res.json({ success: true, data });
});

// ---------- SEO dashboard support ----------

export const listServicesForSeo = asyncHandler(async (req, res) => {
  const result = await service.listServicesForSeo(req.query);
  res.json({ success: true, ...result });
});
