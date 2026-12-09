import mongoose from 'mongoose';
import { cloudinaryMediaSchema } from './schemas/cloudinaryMedia.js';

export const SERVICE_STATUS = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
  ARCHIVED: 'archived',
});

export const SERVICE_TEMPLATES = Object.freeze([
  'corporate',
  'healthcare',
  'consulting',
  'minimal',
  'process',
  'custom',
]);

export const SERVICE_SECTION_TYPES = Object.freeze([
  'text-image',
  'features',
  'icon-grid',
  'process',
  'services-grid',
  'columns',
  'checklist',
  'cta',
  'stats',
  'faq',
  'rich-text',
  'testimonial',
  'custom',
]);

const seoSchema = new mongoose.Schema(
  {
    metaTitle: { type: String, trim: true, maxlength: 120, default: '' },
    metaDescription: { type: String, trim: true, maxlength: 320, default: '' },
    canonicalUrl: { type: String, trim: true, maxlength: 1000, default: '' },
    robotsIndex: { type: Boolean, default: true },
    robotsFollow: { type: Boolean, default: true },
    ogTitle: { type: String, trim: true, maxlength: 120, default: '' },
    ogDescription: { type: String, trim: true, maxlength: 320, default: '' },
    ogImage: { type: String, trim: true, maxlength: 1000, default: '' },
    twitterTitle: { type: String, trim: true, maxlength: 120, default: '' },
    twitterDescription: { type: String, trim: true, maxlength: 320, default: '' },
    twitterImage: { type: String, trim: true, maxlength: 1000, default: '' },
    focusKeyword: { type: String, trim: true, maxlength: 100, default: '' },
    secondaryKeywords: { type: [String], default: [] },
    schemaType: { type: String, trim: true, maxlength: 80, default: 'Service' },
    schemaData: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    imageAlt: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false }
);

const ctaSchema = new mongoose.Schema(
  {
    text: { type: String, trim: true, maxlength: 120, default: '' },
    url: { type: String, trim: true, maxlength: 1000, default: '' },
    style: { type: String, enum: ['primary', 'secondary', 'outline'], default: 'primary' },
  },
  { _id: false }
);

const sectionItemSchema = new mongoose.Schema(
  {
    icon: { type: String, trim: true, maxlength: 80, default: '' },
    title: { type: String, trim: true, maxlength: 200, default: '' },
    heading: { type: String, trim: true, maxlength: 200, default: '' },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    text: { type: String, trim: true, maxlength: 2000, default: '' },
    bullets: { type: [String], default: [] },
    link: { type: String, trim: true, maxlength: 1000, default: '' },
    linkText: { type: String, trim: true, maxlength: 120, default: '' },
    image: { type: cloudinaryMediaSchema, default: null },
    imageAlt: { type: String, trim: true, maxlength: 300, default: '' },
    value: { type: String, trim: true, maxlength: 120, default: '' },
    label: { type: String, trim: true, maxlength: 200, default: '' },
    question: { type: String, trim: true, maxlength: 500, default: '' },
    answer: { type: String, trim: true, maxlength: 5000, default: '' },
    step: { type: Number, min: 0, default: 0 },
  },
  { _id: false, strict: false }
);

const sectionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: SERVICE_SECTION_TYPES,
      required: true,
    },
    heading: { type: String, trim: true, maxlength: 300, default: '' },
    subtitle: { type: String, trim: true, maxlength: 300, default: '' },
    description: { type: String, trim: true, maxlength: 5000, default: '' },
    image: { type: cloudinaryMediaSchema, default: null },
    imageAlt: { type: String, trim: true, maxlength: 300, default: '' },
    imagePosition: { type: String, enum: ['left', 'right'], default: 'right' },
    layout: {
      type: String,
      enum: ['default', 'split', 'grid', 'timeline', 'centered', 'cards'],
      default: 'default',
    },
    align: { type: String, enum: ['left', 'center'], default: 'left' },
    background: { type: String, enum: ['default', 'surface', 'navy', 'brand'], default: 'default' },
    visible: { type: Boolean, default: true },
    order: { type: Number, min: 0, default: 0 },
    items: { type: [sectionItemSchema], default: [] },
    faqs: {
      type: [
        {
          _id: false,
          question: { type: String, trim: true, maxlength: 500, required: true },
          answer: { type: String, trim: true, maxlength: 5000, required: true },
        },
      ],
      default: [],
    },
    stats: {
      type: [
        {
          _id: false,
          value: { type: String, trim: true, maxlength: 120, required: true },
          label: { type: String, trim: true, maxlength: 200, required: true },
          description: { type: String, trim: true, maxlength: 500, default: '' },
        },
      ],
      default: [],
    },
    cta: { type: ctaSchema, default: () => ({}) },
    backgroundImage: { type: cloudinaryMediaSchema, default: null },
    richText: { type: String, default: '' },
  },
  { _id: true }
);

const serviceSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 200, required: true },
    slug: { type: String, trim: true, lowercase: true, maxlength: 200, required: true },
    shortDescription: { type: String, trim: true, maxlength: 500, default: '' },
    heroSubtitle: { type: String, trim: true, maxlength: 300, default: '' },
    heroDescription: { type: String, trim: true, maxlength: 5000, default: '' },
    heroImage: { type: cloudinaryMediaSchema, default: null },
    heroImageAlt: { type: String, trim: true, maxlength: 300, default: '' },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceCategory',
      default: null,
    },
    template: {
      type: String,
      enum: SERVICE_TEMPLATES,
      default: 'corporate',
    },
    designSettings: {
      accentColor: { type: String, trim: true, maxlength: 20, default: '' },
      heroLayout: { type: String, enum: ['split', 'centered', 'minimal'], default: 'split' },
    },
    sections: { type: [sectionSchema], default: [] },
    primaryCTA: { type: ctaSchema, default: () => ({}) },
    secondaryCTA: { type: ctaSchema, default: () => ({}) },
    relatedServices: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
      default: [],
    },
    isFeatured: { type: Boolean, default: false },
    showInNavbar: { type: Boolean, default: true },
    displayOrder: { type: Number, min: 0, default: 0 },
    status: {
      type: String,
      enum: Object.values(SERVICE_STATUS),
      default: SERVICE_STATUS.DRAFT,
      index: true,
    },
    seo: { type: seoSchema, default: () => ({}) },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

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

/**
 * Normalize any stored image value to a Cloudinary subdoc-compatible shape.
 * Handles legacy plain strings ('' → null, URL → media object) so saves never
 * fail with "Tried to set nested object field to primitive value".
 */
export function toMediaValue(value) {
  if (value == null) return value;
  if (typeof value === 'string') {
    if (!value) return null;
    return {
      provider: 'cloudinary',
      publicId: publicIdFromUrl(value) || 'external',
      secureUrl: value,
    };
  }
  if (typeof value === 'object') {
    // Mongoose subdoc or plain object — ensure it has required fields.
    if (!value.publicId && !value.secureUrl) return null;
    if (!value.publicId && value.secureUrl) {
      const plain = value.toObject ? value.toObject() : { ...value };
      return { ...plain, publicId: publicIdFromUrl(plain.secureUrl) || 'external' };
    }
    return value;
  }
  return null;
}

/** Normalize all image fields on a service doc before validation/save. */
function normalizeServiceMedia(doc) {
  if (!doc) return;
  doc.heroImage = toMediaValue(doc.heroImage);
  const sections = doc.sections;
  if (!sections || !sections.length) return;
  for (const s of sections) {
    s.image = toMediaValue(s.image);
    s.backgroundImage = toMediaValue(s.backgroundImage);
    if (s.items?.length) {
      for (const it of s.items) it.image = toMediaValue(it.image);
    }
  }
}

serviceSchema.pre('validate', function normalizeMediaBeforeValidate() {
  normalizeServiceMedia(this);
});
serviceSchema.pre('save', function normalizeMediaBeforeSave() {
  normalizeServiceMedia(this);
});

serviceSchema.index({ slug: 1 }, { unique: true });
serviceSchema.index({ status: 1, displayOrder: 1 });
serviceSchema.index({ deletedAt: 1, status: 1 });
serviceSchema.index({ category: 1, status: 1 });

/** Cloudinary subdoc or legacy plain string → display URL. */
function imageUrl(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.secureUrl || '';
}

/** Cloudinary subdoc or legacy plain string → admin payload (object or string). */
function imageObject(value) {
  if (!value) return null;
  if (typeof value === 'string') return value || null;
  return value;
}

function sectionPublic(section) {
  const obj = section.toObject ? section.toObject() : { ...section };
  obj.image = imageUrl(obj.image);
  obj.backgroundImage = imageUrl(obj.backgroundImage);
  obj.items = (obj.items || []).map((it) => ({ ...it, image: imageUrl(it.image) }));
  return obj;
}

function sectionAdmin(section) {
  const obj = section.toObject ? section.toObject() : { ...section };
  obj.image = imageObject(obj.image);
  obj.backgroundImage = imageObject(obj.backgroundImage);
  obj.items = (obj.items || []).map((it) => ({ ...it, image: imageObject(it.image) }));
  return obj;
}

serviceSchema.methods.toAdminObject = function toAdminObject(categoryName) {
  return {
    id: this._id.toString(),
    title: this.title,
    slug: this.slug,
    shortDescription: this.shortDescription,
    heroSubtitle: this.heroSubtitle,
    heroDescription: this.heroDescription,
    heroImage: imageObject(this.heroImage),
    heroImageAlt: this.heroImageAlt,
    category: this.category ? this.category.toString() : null,
    categoryName: categoryName || null,
    template: this.template,
    designSettings: this.designSettings || {},
    sections: (this.sections || []).map(sectionAdmin),
    primaryCTA: this.primaryCTA || {},
    secondaryCTA: this.secondaryCTA || {},
    relatedServices: (this.relatedServices || []).map((r) => r.toString()),
    isFeatured: this.isFeatured,
    showInNavbar: this.showInNavbar,
    displayOrder: this.displayOrder,
    status: this.status,
    seo: this.seo || {},
    publishedAt: this.publishedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

serviceSchema.methods.toPublicObject = function toPublicObject(categoryName) {
  return {
    id: this._id.toString(),
    title: this.title,
    slug: this.slug,
    shortDescription: this.shortDescription,
    heroSubtitle: this.heroSubtitle,
    heroDescription: this.heroDescription,
    heroImage: imageUrl(this.heroImage),
    heroImageAlt: this.heroImageAlt,
    category: this.category ? this.category.toString() : null,
    categoryName: categoryName || null,
    template: this.template,
    designSettings: this.designSettings || {},
    sections: (this.sections || [])
      .filter((s) => s.visible !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map(sectionPublic),
    primaryCTA: this.primaryCTA || {},
    secondaryCTA: this.secondaryCTA || {},
    relatedServices: (this.relatedServices || []).map((r) => r.toString()),
    isFeatured: this.isFeatured,
    seo: this.seo || {},
    publishedAt: this.publishedAt,
    updatedAt: this.updatedAt,
  };
};

export const Service = mongoose.model('Service', serviceSchema);
