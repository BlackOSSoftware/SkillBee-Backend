import sanitizeHtml from 'sanitize-html';
import { Service, SERVICE_STATUS } from '../../../models/Service.js';
import { ServiceCategory } from '../../../models/ServiceCategory.js';
import { ServicesPageSettings } from '../../../models/ServicesPageSettings.js';
import { AppError } from '../../../utils/AppError.js';
import { buildPagination, getSkip } from '../../../utils/pagination.js';
import { deleteCache, getOrSetCache } from '../../../services/cache/cache.service.js';
import { invalidateSeoCaches } from '../../seo/services/seoCache.service.js';
import { absoluteUrl } from '../../seo/utils/seoPaths.js';
import { getSettingsCached } from '../../seo/services/seoSettings.service.js';
import {
  deleteCloudinaryAsset,
  normalizeCloudinaryInput,
} from '../../../integrations/cloudinary/cloudinary.service.js';

const SETTINGS_KEY = 'default';
const PUBLIC_LIST_CACHE = 'services:public:list';
const NAVBAR_CACHE = 'services:public:navbar';
const SETTINGS_CACHE = 'services:public:settings';
const CATEGORY_CACHE = 'services:public:categories';

function slugifyService(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
}

export async function uniqueSlug(base, excludeId = null) {
  const root = slugifyService(base) || 'service';
  let candidate = root;
  let i = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const filter = { slug: candidate, deletedAt: null };
    if (excludeId) filter._id = { $ne: excludeId };
    const exists = await Service.findOne(filter).select('_id').lean();
    if (!exists) return candidate;
    i += 1;
    candidate = `${root}-${i}`;
  }
}

const ALLOWED_RICH_TAGS = [
  'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li',
  'a', 'h2', 'h3', 'h4', 'blockquote', 'span', 'div',
];
const ALLOWED_RICH_ATTR = {
  a: ['href', 'title', 'target', 'rel'],
  '*': ['class'],
};

function sanitizeRichText(html) {
  if (!html) return '';
  return sanitizeHtml(String(html), {
    allowedTags: ALLOWED_RICH_TAGS,
    allowedAttributes: ALLOWED_RICH_ATTR,
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          rel: 'noopener noreferrer',
          ...(attribs.target === '_blank' ? {} : {}),
        },
      }),
    },
  }).slice(0, 50000);
}

function cleanText(value, max = 5000) {
  return sanitizeHtml(String(value || ''), { allowedTags: [], allowedAttributes: {} })
    .trim()
    .slice(0, max);
}

/** Extract Cloudinary public_id from a res.cloudinary.com URL. */
function publicIdFromUrl(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    const idx = parts.indexOf('upload');
    if (idx === -1) return '';
    const rest = parts.slice(idx + 1).filter((p) => !/^v\d+$/.test(p));
    return rest.join('/').replace(/\.[^.]+$/, '');
  } catch {
    return '';
  }
}

/** Accept Cloudinary media object, legacy URL string, or null/'' to clear. */
function mapServiceImage(input) {
  if (input === undefined) return undefined;
  if (input === null || input === '') return null;
  if (typeof input === 'string') {
    // Legacy/plain URL → wrap as media object so the subdoc schema casts cleanly.
    return {
      provider: 'cloudinary',
      publicId: publicIdFromUrl(input) || 'external',
      secureUrl: input,
    };
  }
  return normalizeCloudinaryInput(input);
}

function imagePublicId(value) {
  if (!value || typeof value === 'string') return null;
  const id = value.publicId || null;
  return id && id !== 'external' ? id : null;
}

function collectServiceImageIds(doc) {
  const ids = new Set();
  const push = (v) => {
    const id = imagePublicId(v);
    if (id) ids.add(id);
  };
  push(doc.heroImage);
  for (const s of doc.sections || []) {
    push(s.image);
    push(s.backgroundImage);
    for (const it of s.items || []) push(it.image);
  }
  return [...ids];
}

/** Delete Cloudinary assets that are no longer referenced by any live service. */
async function deleteOrphanedServiceImages(publicIds, excludeServiceId = null) {
  const unique = [...new Set(publicIds.filter(Boolean))];
  for (const publicId of unique) {
    const stillUsed = await Service.countDocuments({
      deletedAt: null,
      ...(excludeServiceId ? { _id: { $ne: excludeServiceId } } : {}),
      $or: [
        { 'heroImage.publicId': publicId },
        { 'sections.image.publicId': publicId },
        { 'sections.backgroundImage.publicId': publicId },
        { 'sections.items.image.publicId': publicId },
      ],
    });
    if (!stillUsed) {
      await deleteCloudinaryAsset(publicId).catch(() => {});
    }
  }
}

function sanitizeSections(sections = []) {
  return sections.map((s, idx) => ({
    ...s,
    image: mapServiceImage(s.image) ?? null,
    backgroundImage: mapServiceImage(s.backgroundImage) ?? null,
    heading: cleanText(s.heading, 300),
    subtitle: cleanText(s.subtitle, 300),
    description: cleanText(s.description, 5000),
    imageAlt: cleanText(s.imageAlt, 300),
    order: s.order ?? idx,
    items: (s.items || []).map((it) => ({
      ...it,
      title: cleanText(it.title || it.heading, 200),
      heading: cleanText(it.heading, 200),
      description: cleanText(it.description || it.text, 2000),
      text: cleanText(it.text, 2000),
      bullets: (it.bullets || []).map((b) => cleanText(b, 500)).filter(Boolean).slice(0, 30),
      question: cleanText(it.question, 500),
      answer: cleanText(it.answer, 5000),
      label: cleanText(it.label, 200),
      value: cleanText(it.value, 120),
      linkText: cleanText(it.linkText, 120),
      imageAlt: cleanText(it.imageAlt, 300),
      image: mapServiceImage(it.image) ?? null,
    })),
    faqs: (s.faqs || []).map((f) => ({
      question: cleanText(f.question, 500),
      answer: cleanText(f.answer, 5000),
    })),
    stats: (s.stats || []).map((st) => ({
      value: cleanText(st.value, 120),
      label: cleanText(st.label, 200),
      description: cleanText(st.description, 500),
    })),
    richText: s.type === 'rich-text' ? sanitizeRichText(s.richText) : '',
  }));
}

function sanitizeSeo(seo = {}) {
  const out = {};
  for (const [k, v] of Object.entries(seo)) {
    if (v === undefined) continue;
    if (typeof v === 'string') out[k] = cleanText(v, k === 'metaDescription' || k === 'ogDescription' || k === 'twitterDescription' ? 320 : k === 'canonicalUrl' || k === 'ogImage' || k === 'twitterImage' ? 1000 : 200);
    else if (Array.isArray(v)) out[k] = v.map((x) => cleanText(x, 100)).filter(Boolean).slice(0, 20);
    else if (typeof v === 'object' && v !== null) out[k] = v;
    else out[k] = v;
  }
  return out;
}

export async function invalidatePublicCaches() {
  await Promise.all([
    deleteCache(PUBLIC_LIST_CACHE),
    deleteCache(NAVBAR_CACHE),
    deleteCache(SETTINGS_CACHE),
    deleteCache(CATEGORY_CACHE),
    invalidateSeoCaches(),
  ]);
}

async function categoryNameMap(ids = []) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const rows = await ServiceCategory.find({ _id: { $in: unique } }).select('name').lean();
  return new Map(rows.map((r) => [r._id.toString(), r.name]));
}

// ---------- Public ----------

export async function listPublicServices(query = {}) {
  const page = Number(query.page) || 1;
  const limit = Math.min(Number(query.limit) || 12, 50);
  const filter = { status: SERVICE_STATUS.PUBLISHED, deletedAt: null };
  if (query.category) {
    const cat = await ServiceCategory.findOne({
      $or: [{ slug: String(query.category) }, { _id: /^[a-f\d]{24}$/i.test(String(query.category)) ? query.category : null }],
      status: 'active',
      deletedAt: null,
    }).select('_id').lean();
    if (!cat) return { services: [], pagination: buildPagination({ page, limit, total: 0 }) };
    filter.category = cat._id;
  }
  if (query.featured === 'true') filter.isFeatured = true;

  const cacheKey = `${PUBLIC_LIST_CACHE}:${JSON.stringify(query)}`;
  return getOrSetCache(cacheKey, 120, async () => {
    const [rows, total] = await Promise.all([
      Service.find(filter)
        .sort({ isFeatured: -1, displayOrder: 1, title: 1 })
        .skip(getSkip({ page, limit }))
        .limit(limit)
        .populate('category', 'name slug')
        .lean(),
      Service.countDocuments(filter),
    ]);
    const services = rows.map((r) => ({
      id: r._id.toString(),
      title: r.title,
      slug: r.slug,
      shortDescription: r.shortDescription,
      heroImage: r.heroImage?.secureUrl || (typeof r.heroImage === 'string' ? r.heroImage : ''),
      heroImageAlt: r.heroImageAlt,
      category: r.category ? { id: r.category._id.toString(), name: r.category.name, slug: r.category.slug } : null,
      template: r.template,
      isFeatured: r.isFeatured,
      primaryCTA: r.primaryCTA || {},
      seo: {
        metaTitle: r.seo?.metaTitle || '',
        metaDescription: r.seo?.metaDescription || r.shortDescription || '',
        ogImage: r.seo?.ogImage || r.heroImage || '',
      },
      updatedAt: r.updatedAt,
    }));
    return { services, pagination: buildPagination({ page, limit, total }) };
  });
}

export async function getPublicServiceBySlug(slugValue) {
  const doc = await Service.findOne({
    slug: String(slugValue).toLowerCase(),
    status: SERVICE_STATUS.PUBLISHED,
    deletedAt: null,
  }).populate('category', 'name slug').lean();
  if (!doc) return null;

  // Resolve related services (published only)
  const relatedIds = (doc.relatedServices || []).map(String);
  let related = [];
  if (relatedIds.length) {
    related = await Service.find({
      _id: { $in: relatedIds },
      status: SERVICE_STATUS.PUBLISHED,
      deletedAt: null,
    })
      .select('title slug shortDescription heroImage heroImageAlt template')
      .sort({ displayOrder: 1 })
      .limit(6)
      .lean();
  }

  const settings = await getSettingsCached();
  const seo = doc.seo || {};
  const path = `/services/${doc.slug}`;

  return {
    service: {
      id: doc._id.toString(),
      title: doc.title,
      slug: doc.slug,
      shortDescription: doc.shortDescription,
      heroSubtitle: doc.heroSubtitle,
      heroDescription: doc.heroDescription,
      heroImage: doc.heroImage?.secureUrl || (typeof doc.heroImage === 'string' ? doc.heroImage : ''),
      heroImageAlt: doc.heroImageAlt || doc.title,
      category: doc.category ? { id: doc.category._id.toString(), name: doc.category.name, slug: doc.category.slug } : null,
      template: doc.template,
      designSettings: doc.designSettings || {},
      sections: (doc.sections || [])
        .filter((s) => s.visible !== false)
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((s) => ({
          ...s,
          image: s.image?.secureUrl || (typeof s.image === 'string' ? s.image : ''),
          backgroundImage: s.backgroundImage?.secureUrl || (typeof s.backgroundImage === 'string' ? s.backgroundImage : ''),
          items: (s.items || []).map((it) => ({
            ...it,
            image: it.image?.secureUrl || (typeof it.image === 'string' ? it.image : ''),
          })),
        })),
      primaryCTA: doc.primaryCTA || {},
      secondaryCTA: doc.secondaryCTA || {},
      isFeatured: doc.isFeatured,
      publishedAt: doc.publishedAt,
      updatedAt: doc.updatedAt,
    },
    related: related.map((r) => ({
      id: r._id.toString(),
      title: r.title,
      slug: r.slug,
      shortDescription: r.shortDescription,
      heroImage: r.heroImage?.secureUrl || (typeof r.heroImage === 'string' ? r.heroImage : ''),
      heroImageAlt: r.heroImageAlt,
      template: r.template,
    })),
    seo: {
      metaTitle: seo.metaTitle || doc.title,
      metaDescription: seo.metaDescription || doc.shortDescription || doc.heroSubtitle || '',
      canonicalUrl: seo.canonicalUrl || absoluteUrl(settings.siteUrl, path),
      robotsIndex: seo.robotsIndex !== false,
      robotsFollow: seo.robotsFollow !== false,
      ogTitle: seo.ogTitle || seo.metaTitle || doc.title,
      ogDescription: seo.ogDescription || seo.metaDescription || doc.shortDescription || '',
      ogImage: seo.ogImage || doc.heroImage?.secureUrl || (typeof doc.heroImage === 'string' ? doc.heroImage : '') || settings.defaultOgImage || '',
      twitterTitle: seo.twitterTitle || seo.ogTitle || doc.title,
      twitterDescription: seo.twitterDescription || seo.ogDescription || '',
      twitterImage: seo.twitterImage || seo.ogImage || doc.heroImage?.secureUrl || (typeof doc.heroImage === 'string' ? doc.heroImage : '') || '',
      focusKeyword: seo.focusKeyword || '',
      schemaType: seo.schemaType || 'Service',
      schemaData: seo.schemaData || {},
      imageAlt: seo.imageAlt || doc.heroImageAlt || doc.title,
    },
    path,
  };
}

export async function listNavbarServices() {
  return getOrSetCache(NAVBAR_CACHE, 120, async () => {
    const rows = await Service.find({
      status: SERVICE_STATUS.PUBLISHED,
      deletedAt: null,
      showInNavbar: true,
    })
      .select('title slug shortDescription displayOrder isFeatured')
      .sort({ isFeatured: -1, displayOrder: 1, title: 1 })
      .limit(20)
      .lean();
    return rows.map((r) => ({
      id: r._id.toString(),
      title: r.title,
      slug: r.slug,
      shortDescription: r.shortDescription,
      href: `/services/${r.slug}`,
    }));
  });
}

export async function listPublicCategories() {
  return getOrSetCache(CATEGORY_CACHE, 300, async () => {
    const rows = await ServiceCategory.find({ status: 'active', deletedAt: null })
      .sort({ displayOrder: 1, name: 1 })
      .lean();
    return rows.map((r) => ({
      id: r._id.toString(),
      name: r.name,
      slug: r.slug,
      description: r.description,
      icon: r.icon,
    }));
  });
}

export async function getPublicServicesSettings() {
  return getOrSetCache(SETTINGS_CACHE, 120, async () => {
    const doc = await getSettingsDoc();
    return doc.toSettingsObject();
  });
}

// ---------- Admin: services ----------

async function getSettingsDoc() {
  let doc = await ServicesPageSettings.findOne({ key: SETTINGS_KEY });
  if (!doc) doc = await ServicesPageSettings.create({ key: SETTINGS_KEY });
  return doc;
}

export async function listAdminServices(query = {}) {
  const page = Number(query.page) || 1;
  const limit = Math.min(Number(query.limit) || 20, 100);
  const filter = { deletedAt: null };
  if (query.status && query.status !== 'all') filter.status = query.status;
  if (query.category) filter.category = query.category;
  if (query.template) filter.template = query.template;
  if (query.featured === 'true') filter.isFeatured = true;
  if (query.featured === 'false') filter.isFeatured = false;
  if (query.search) {
    const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: rx }, { slug: rx }, { shortDescription: rx }];
  }
  const sortMap = {
    displayOrder: { displayOrder: 1, title: 1 },
    title: { title: 1 },
    updatedAt: { updatedAt: -1 },
    createdAt: { createdAt: -1 },
  };
  const sort = sortMap[query.sort] || { displayOrder: 1, updatedAt: -1 };
  if (query.order === 'desc' && query.sort !== 'updatedAt' && query.sort !== 'createdAt') {
    sort[Object.keys(sort)[0]] = -1;
  }

  const [rows, total, statsAgg] = await Promise.all([
    Service.find(filter)
      .sort(sort)
      .skip(getSkip({ page, limit }))
      .limit(limit)
      .populate('category', 'name slug')
      .lean(),
    Service.countDocuments(filter),
    Service.aggregate([
      { $match: { deletedAt: null } },
      {
        $group: {
          _id: null,
          published: { $sum: { $cond: [{ $eq: ['$status', 'published'] }, 1, 0] } },
          draft: { $sum: { $cond: [{ $eq: ['$status', 'draft'] }, 1, 0] } },
          archived: { $sum: { $cond: [{ $eq: ['$status', 'archived'] }, 1, 0] } },
          featured: { $sum: { $cond: ['$isFeatured', 1, 0] } },
          navbar: { $sum: { $cond: ['$showInNavbar', 1, 0] } },
        },
      },
    ]),
  ]);
  const stats = statsAgg[0] || { published: 0, draft: 0, archived: 0, featured: 0, navbar: 0 };
  const catIds = rows.map((r) => r.category?._id || r.category).filter(Boolean);
  const names = await categoryNameMap(catIds);

  const services = rows.map((r) => {
    const catId = r.category?._id ? r.category._id.toString() : r.category ? String(r.category) : null;
    return {
      id: r._id.toString(),
      title: r.title,
      slug: r.slug,
      shortDescription: r.shortDescription,
      heroImage: r.heroImage,
      category: catId,
      categoryName: r.category?.name || (catId ? names.get(catId) : null) || null,
      template: r.template,
      status: r.status,
      isFeatured: r.isFeatured,
      showInNavbar: r.showInNavbar,
      displayOrder: r.displayOrder,
      seoStatus: seoCompleteness(r),
      sectionsCount: (r.sections || []).length,
      updatedAt: r.updatedAt,
      publishedAt: r.publishedAt,
    };
  });

  return { services, stats, pagination: buildPagination({ page, limit, total }) };
}

function seoCompleteness(doc) {
  const seo = doc.seo || {};
  const checks = {
    title: Boolean(seo.metaTitle),
    description: Boolean(seo.metaDescription),
    imageAlt: Boolean(seo.imageAlt || doc.heroImageAlt),
  };
  const score = Object.values(checks).filter(Boolean).length;
  return { score, total: 3, complete: score === 3, checks };
}

export async function getAdminService(id) {
  const doc = await Service.findOne({ _id: id, deletedAt: null })
    .populate('category', 'name slug')
    .lean();
  if (!doc) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const names = await categoryNameMap([doc.category?._id || doc.category].filter(Boolean));
  const catId = doc.category?._id ? doc.category._id.toString() : doc.category ? String(doc.category) : null;
  return {
    ...doc,
    id: doc._id.toString(),
    category: catId,
    categoryName: doc.category?.name || (catId ? names.get(catId) : null) || null,
    relatedServices: (doc.relatedServices || []).map(String),
    seoStatus: seoCompleteness(doc),
  };
}

export async function createService(req, input) {
  const slug = await uniqueSlug(input.slug || input.title);
  const doc = await Service.create({
    title: cleanText(input.title, 200),
    slug,
    shortDescription: cleanText(input.shortDescription, 500),
    heroSubtitle: cleanText(input.heroSubtitle, 300),
    heroDescription: cleanText(input.heroDescription, 5000),
    heroImage: mapServiceImage(input.heroImage) ?? null,
    heroImageAlt: cleanText(input.heroImageAlt, 300),
    category: input.category || null,
    template: input.template || 'corporate',
    designSettings: input.designSettings || {},
    sections: sanitizeSections(input.sections || []),
    primaryCTA: input.primaryCTA || {},
    secondaryCTA: input.secondaryCTA || {},
    relatedServices: input.relatedServices || [],
    isFeatured: Boolean(input.isFeatured),
    showInNavbar: input.showInNavbar !== false,
    displayOrder: input.displayOrder ?? 0,
    status: input.status || SERVICE_STATUS.DRAFT,
    seo: sanitizeSeo(input.seo || {}),
    createdBy: req.user._id,
    updatedBy: req.user._id,
    publishedAt: input.status === SERVICE_STATUS.PUBLISHED ? new Date() : null,
  });
  await invalidatePublicCaches();
  return getAdminService(doc._id);
}

export async function updateService(req, id, input) {
  const doc = await Service.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');

  const wasPublished = doc.status === SERVICE_STATUS.PUBLISHED;
  const previousImageIds = collectServiceImageIds(doc);

  if (input.title !== undefined) doc.title = cleanText(input.title, 200);
  if (input.slug !== undefined && input.slug !== doc.slug) {
    doc.slug = await uniqueSlug(input.slug, doc._id);
  }
  if (input.shortDescription !== undefined) doc.shortDescription = cleanText(input.shortDescription, 500);
  if (input.heroSubtitle !== undefined) doc.heroSubtitle = cleanText(input.heroSubtitle, 300);
  if (input.heroDescription !== undefined) doc.heroDescription = cleanText(input.heroDescription, 5000);
  if (input.heroImage !== undefined) doc.heroImage = mapServiceImage(input.heroImage) ?? null;
  if (input.heroImageAlt !== undefined) doc.heroImageAlt = cleanText(input.heroImageAlt, 300);
  if (input.category !== undefined) doc.category = input.category || null;
  if (input.template !== undefined) doc.template = input.template;
  if (input.designSettings !== undefined) doc.designSettings = { ...(doc.designSettings?.toObject?.() || doc.designSettings || {}), ...input.designSettings };
  if (input.sections !== undefined) doc.sections = sanitizeSections(input.sections);
  if (input.primaryCTA !== undefined) doc.primaryCTA = input.primaryCTA;
  if (input.secondaryCTA !== undefined) doc.secondaryCTA = input.secondaryCTA;
  if (input.relatedServices !== undefined) doc.relatedServices = input.relatedServices;
  if (input.isFeatured !== undefined) doc.isFeatured = Boolean(input.isFeatured);
  if (input.showInNavbar !== undefined) doc.showInNavbar = Boolean(input.showInNavbar);
  if (input.displayOrder !== undefined) doc.displayOrder = input.displayOrder;
  if (input.status !== undefined) {
    doc.status = input.status;
    if (input.status === SERVICE_STATUS.PUBLISHED && !doc.publishedAt) doc.publishedAt = new Date();
    if (input.status !== SERVICE_STATUS.PUBLISHED) doc.publishedAt = doc.publishedAt;
  }
  if (input.seo !== undefined) doc.seo = { ...(doc.seo?.toObject?.() || doc.seo || {}), ...sanitizeSeo(input.seo) };

  doc.updatedBy = req.user._id;
  try {
    await doc.save();
  } catch (err) {
    if (err?.code === 11000) throw new AppError('Slug already in use', 409, 'DUPLICATE_SLUG');
    throw err;
  }
  const removed = previousImageIds.filter((pid) => !collectServiceImageIds(doc).includes(pid));
  if (removed.length) void deleteOrphanedServiceImages(removed, doc._id);
  await invalidatePublicCaches();
  void wasPublished;
  return getAdminService(doc._id);
}

export async function updateServiceSections(req, id, sections) {
  const doc = await Service.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const previousImageIds = collectServiceImageIds(doc);
  doc.sections = sanitizeSections(sections);
  doc.updatedBy = req.user._id;
  await doc.save();
  const removed = previousImageIds.filter((pid) => !collectServiceImageIds(doc).includes(pid));
  if (removed.length) void deleteOrphanedServiceImages(removed, doc._id);
  await invalidatePublicCaches();
  return getAdminService(doc._id);
}

export async function setServiceStatus(req, id, status) {
  const doc = await Service.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  doc.status = status;
  if (status === SERVICE_STATUS.PUBLISHED && !doc.publishedAt) doc.publishedAt = new Date();
  doc.updatedBy = req.user._id;
  await doc.save();
  await invalidatePublicCaches();
  return getAdminService(doc._id);
}

export async function duplicateService(req, id) {
  const doc = await Service.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const copy = doc.toObject();
  delete copy._id;
  delete copy.createdAt;
  delete copy.updatedAt;
  copy.title = `${doc.title} (Copy)`;
  copy.slug = await uniqueSlug(`${doc.slug}-copy`);
  copy.status = SERVICE_STATUS.DRAFT;
  copy.publishedAt = null;
  copy.isFeatured = false;
  copy.showInNavbar = false;
  copy.displayOrder = doc.displayOrder + 1;
  copy.createdBy = req.user._id;
  copy.updatedBy = req.user._id;
  const created = await Service.create(copy);
  await invalidatePublicCaches();
  return getAdminService(created._id);
}

export async function deleteService(req, id) {
  const doc = await Service.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  // Soft delete — preserves URL history; slug freed for reuse via deletedAt filter.
  const imageIds = collectServiceImageIds(doc);
  doc.deletedAt = new Date();
  doc.status = SERVICE_STATUS.ARCHIVED;
  doc.updatedBy = req.user._id;
  await doc.save();
  if (imageIds.length) void deleteOrphanedServiceImages(imageIds, doc._id);
  await invalidatePublicCaches();
  return { id: doc._id.toString(), deleted: true };
}

export async function reorderServices(items) {
  const ops = items.map((it) => ({
    updateOne: {
      filter: { _id: it.id, deletedAt: null },
      update: { $set: { displayOrder: it.displayOrder } },
    },
  }));
  if (ops.length) await Service.bulkWrite(ops, { ordered: false });
  await invalidatePublicCaches();
  return { updated: ops.length };
}

// ---------- Admin: categories ----------

export async function listAdminCategories() {
  const rows = await ServiceCategory.find({ deletedAt: null }).sort({ displayOrder: 1, name: 1 }).lean();
  const counts = await Service.aggregate([
    { $match: { deletedAt: null, category: { $ne: null } } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  return rows.map((r) => ({
    id: r._id.toString(),
    name: r.name,
    slug: r.slug,
    description: r.description,
    icon: r.icon,
    status: r.status,
    displayOrder: r.displayOrder,
    servicesCount: countMap.get(r._id.toString()) || 0,
  }));
}

async function uniqueCategorySlug(base, excludeId = null) {
  const root = slugifyService(base) || 'category';
  let candidate = root;
  let i = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const filter = { slug: candidate, deletedAt: null };
    if (excludeId) filter._id = { $ne: excludeId };
    const exists = await ServiceCategory.findOne(filter).select('_id').lean();
    if (!exists) return candidate;
    i += 1;
    candidate = `${root}-${i}`;
  }
}

export async function createCategory(input) {
  const slug = await uniqueCategorySlug(input.slug || input.name);
  const doc = await ServiceCategory.create({
    name: cleanText(input.name, 120),
    slug,
    description: cleanText(input.description, 500),
    icon: cleanText(input.icon, 80),
    status: input.status || 'active',
    displayOrder: input.displayOrder ?? 0,
  });
  await invalidatePublicCaches();
  return doc.toCategoryObject();
}

export async function updateCategory(id, input) {
  const doc = await ServiceCategory.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  if (input.name !== undefined) doc.name = cleanText(input.name, 120);
  if (input.slug !== undefined && input.slug !== doc.slug) {
    doc.slug = await uniqueCategorySlug(input.slug, doc._id);
  }
  if (input.description !== undefined) doc.description = cleanText(input.description, 500);
  if (input.icon !== undefined) doc.icon = cleanText(input.icon, 80);
  if (input.status !== undefined) doc.status = input.status;
  if (input.displayOrder !== undefined) doc.displayOrder = input.displayOrder;
  try {
    await doc.save();
  } catch (err) {
    if (err?.code === 11000) throw new AppError('Slug already in use', 409, 'DUPLICATE_SLUG');
    throw err;
  }
  await invalidatePublicCaches();
  return doc.toCategoryObject();
}

export async function deleteCategory(id) {
  const doc = await ServiceCategory.findOne({ _id: id, deletedAt: null });
  if (!doc) throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  const inUse = await Service.countDocuments({ category: doc._id, deletedAt: null });
  if (inUse > 0) {
    throw new AppError(`Category is used by ${inUse} service(s). Reassign them first.`, 409, 'CATEGORY_IN_USE');
  }
  doc.deletedAt = new Date();
  doc.status = 'inactive';
  await doc.save();
  await invalidatePublicCaches();
  return { id: doc._id.toString(), deleted: true };
}

// ---------- Admin: settings ----------

export async function getAdminSettings() {
  const doc = await getSettingsDoc();
  return doc.toSettingsObject();
}

export async function updateSettings(req, input) {
  const doc = await getSettingsDoc();
  const previousHeroId = imagePublicId(doc.heroImage);
  if (input.heroHeading !== undefined) doc.heroHeading = cleanText(input.heroHeading, 300);
  if (input.heroDescription !== undefined) doc.heroDescription = cleanText(input.heroDescription, 1000);
  if (input.heroImage !== undefined) doc.heroImage = mapServiceImage(input.heroImage) ?? null;
  if (input.heroImageAlt !== undefined) doc.heroImageAlt = cleanText(input.heroImageAlt, 300);
  if (input.showCategoryFilter !== undefined) doc.showCategoryFilter = Boolean(input.showCategoryFilter);
  if (input.pageSEO !== undefined) {
    doc.pageSEO = { ...(doc.pageSEO?.toObject?.() || doc.pageSEO || {}), ...sanitizeSeo(input.pageSEO) };
  }
  doc.updatedBy = req.user._id;
  await doc.save();
  const newHeroId = imagePublicId(doc.heroImage);
  if (previousHeroId && previousHeroId !== newHeroId) {
    void deleteCloudinaryAsset(previousHeroId).catch(() => {});
  }
  await invalidatePublicCaches();
  return doc.toSettingsObject();
}

// ---------- SEO helpers for admin dashboard ----------

export async function listServicesForSeo(query = {}) {
  const page = Number(query.page) || 1;
  const limit = Math.min(Number(query.limit) || 50, 100);
  const filter = { deletedAt: null };
  if (query.search) {
    const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: rx }, { slug: rx }];
  }
  const [rows, total] = await Promise.all([
    Service.find(filter)
      .sort({ updatedAt: -1 })
      .skip(getSkip({ page, limit }))
      .limit(limit)
      .lean(),
    Service.countDocuments(filter),
  ]);
  const settings = await getSettingsCached();
  return {
    data: rows.map((r) => {
      const seo = r.seo || {};
      const path = `/services/${r.slug}`;
      return {
        id: r._id.toString(),
        title: r.title,
        slug: r.slug,
        status: r.status,
        publicPath: path,
        seoTitle: seo.metaTitle || '',
        metaDescription: seo.metaDescription || '',
        canonicalUrl: seo.canonicalUrl || absoluteUrl(settings.siteUrl, path),
        robotsIndex: seo.robotsIndex !== false,
        robotsFollow: seo.robotsFollow !== false,
        ogTitle: seo.ogTitle || '',
        ogDescription: seo.ogDescription || '',
        ogImage: seo.ogImage || r.heroImage?.secureUrl || (typeof r.heroImage === 'string' ? r.heroImage : '') || '',
        focusKeyword: seo.focusKeyword || '',
        seoStatus: seoCompleteness(r),
        updatedAt: r.updatedAt,
      };
    }),
    pagination: buildPagination({ page, limit, total }),
  };
}

