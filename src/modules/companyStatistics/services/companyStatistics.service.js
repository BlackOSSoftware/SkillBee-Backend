import { CompanyStatistics } from '../../../models/CompanyStatistics.js';
import { deleteCache, getOrSetCache } from '../../../services/cache/cache.service.js';

const CACHE_KEY = 'company:statistics:public';
const SINGLETON_KEY = 'default';

export async function getOrCreateCompanyStatistics() {
  let doc = await CompanyStatistics.findOne({ key: SINGLETON_KEY });
  if (!doc) {
    doc = await CompanyStatistics.create({ key: SINGLETON_KEY });
  }
  return doc;
}

export async function getAdminCompanyStatistics() {
  const doc = await CompanyStatistics.findOne({ key: SINGLETON_KEY })
    .populate('updatedBy', 'firstName lastName email')
    .lean();
  if (!doc) {
    const created = await getOrCreateCompanyStatistics();
    return created.toAdminObject();
  }
  const updatedBy = doc.updatedBy?._id
    ? {
        id: doc.updatedBy._id.toString(),
        firstName: doc.updatedBy.firstName,
        lastName: doc.updatedBy.lastName,
        email: doc.updatedBy.email,
      }
    : doc.updatedBy || null;
  return {
    id: doc._id.toString(),
    yearsInBusiness: doc.yearsInBusiness,
    students: doc.students,
    placements: doc.placements,
    lecturers: doc.lecturers,
    staff: doc.staff,
    courses: doc.courses,
    updatedBy,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function getPublicCompanyStatistics() {
  return getOrSetCache(CACHE_KEY, 300, async () => {
    const doc = await getOrCreateCompanyStatistics();
    return doc.toPublicObject();
  });
}

/**
 * Replace all six counters. `yearsInBusiness` is manually managed — admins
 * set the displayed value directly; it is never auto-derived from a founding
 * year so the two approaches cannot conflict.
 */
export async function updateCompanyStatistics(req, input) {
  const doc = await getOrCreateCompanyStatistics();
  doc.yearsInBusiness = input.yearsInBusiness;
  doc.students = input.students;
  doc.placements = input.placements;
  doc.lecturers = input.lecturers;
  doc.staff = input.staff;
  doc.courses = input.courses;
  doc.updatedBy = req.user._id;
  await doc.save();
  await deleteCache(CACHE_KEY);
  const fresh = await CompanyStatistics.findById(doc._id)
    .populate('updatedBy', 'firstName lastName email')
    .lean();
  const updatedBy = fresh?.updatedBy?._id
    ? {
        id: fresh.updatedBy._id.toString(),
        firstName: fresh.updatedBy.firstName,
        lastName: fresh.updatedBy.lastName,
        email: fresh.updatedBy.email,
      }
    : fresh?.updatedBy || null;
  return {
    id: doc._id.toString(),
    yearsInBusiness: doc.yearsInBusiness,
    students: doc.students,
    placements: doc.placements,
    lecturers: doc.lecturers,
    staff: doc.staff,
    courses: doc.courses,
    updatedBy,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
