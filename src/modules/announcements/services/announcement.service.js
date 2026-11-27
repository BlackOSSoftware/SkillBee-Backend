import { Announcement } from '../../../models/Announcement.js';
import { AppError } from '../../../utils/AppError.js';
import { buildPagination, getSkip } from '../../../utils/pagination.js';
import { clearCacheByPrefix, getOrSetCache } from '../../../services/cache/cache.service.js';

const PUBLIC_PREFIX = 'announcement:public:';
const PUBLIC_KEY = `${PUBLIC_PREFIX}list`;

async function invalidateAnnouncementCaches() {
  await clearCacheByPrefix(PUBLIC_PREFIX);
}

function cleanLink(value) {
  if (value === undefined) return undefined;
  const link = String(value ?? '').trim();
  return link;
}

export async function listAdminAnnouncements(query) {
  const filter = { deletedAt: null };
  if (query.search) {
    const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ message: rx }, { title: rx }];
  }
  const skip = getSkip(query);
  const [rows, total] = await Promise.all([
    Announcement.find(filter)
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Announcement.countDocuments(filter),
  ]);
  return {
    data: rows.map((r) => Announcement.hydrate(r).toAdminObject()),
    pagination: buildPagination({ page: query.page, limit: query.limit, total }),
  };
}

export async function getAdminAnnouncement(id) {
  const doc = await Announcement.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Announcement not found', 404, 'ANNOUNCEMENT_NOT_FOUND');
  return doc.toAdminObject();
}

export async function createAnnouncement(req, input) {
  const doc = await Announcement.create({
    title: String(input.title ?? '').trim().slice(0, 200),
    message: String(input.message).trim().slice(0, 500),
    link: cleanLink(input.link) ?? '',
    isActive: input.isActive !== false,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await invalidateAnnouncementCaches();
  return doc.toAdminObject();
}

export async function updateAnnouncement(req, id, input) {
  const doc = await Announcement.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Announcement not found', 404, 'ANNOUNCEMENT_NOT_FOUND');
  if (input.title !== undefined) doc.title = String(input.title).trim().slice(0, 200);
  if (input.message !== undefined) doc.message = String(input.message).trim().slice(0, 500);
  if (input.link !== undefined) doc.link = cleanLink(input.link) ?? '';
  if (input.isActive !== undefined) doc.isActive = Boolean(input.isActive);
  doc.updatedBy = req.user._id;
  await doc.save();
  await invalidateAnnouncementCaches();
  return doc.toAdminObject();
}

export async function deleteAnnouncement(req, id) {
  const doc = await Announcement.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Announcement not found', 404, 'ANNOUNCEMENT_NOT_FOUND');
  doc.deletedAt = new Date();
  doc.updatedBy = req.user._id;
  await doc.save();
  await invalidateAnnouncementCaches();
  return doc.toAdminObject();
}

export async function listPublicAnnouncements() {
  return getOrSetCache(PUBLIC_KEY, 120, async () => {
    const rows = await Announcement.find({ deletedAt: null, isActive: true })
      .sort({ createdAt: 1 })
      .limit(20)
      .lean();
    return rows.map((r) => Announcement.hydrate(r).toPublicObject());
  });
}
