import { z } from 'zod';
import { SERVICE_SECTION_TYPES, SERVICE_TEMPLATES } from '../../../models/Service.js';
import { cloudinaryMediaInput } from '../../courses/validators/common.js';

const httpUrlLoose = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Must be a valid http(s) URL or empty');

/** Strip Mongoose subdoc `_id` (and any extra keys) before strict media validation. */
const stripMediaMeta = (v) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const { _id, ...rest } = v;
    return rest;
  }
  return v;
};

/** Cloudinary media object, legacy URL string, or null to clear. */
const serviceImage = z
  .preprocess(stripMediaMeta, z.union([cloudinaryMediaInput, z.literal(''), httpUrlLoose]))
  .nullable()
  .optional();

const slug = z
  .string()
  .trim()
  .min(2)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase words separated by hyphens');

const httpUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Must be a valid http(s) URL or empty');

/** Internal path or absolute http(s) URL (for item links). */
const linkUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === '' || v.startsWith('/') || /^https?:\/\//i.test(v), 'Must be a path or http(s) URL');

const ctaSchema = z
  .object({
    text: z.string().trim().max(120).default(''),
    url: linkUrl.default(''),
    style: z.enum(['primary', 'secondary', 'outline']).default('primary'),
  })
  .strict();

const sectionItemSchema = z
  .object({
    icon: z.string().trim().max(80).optional(),
    title: z.string().trim().max(200).optional(),
    heading: z.string().trim().max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    text: z.string().trim().max(2000).optional(),
    bullets: z.array(z.string().trim().max(500)).max(30).optional(),
    link: linkUrl.optional(),
    linkText: z.string().trim().max(120).optional(),
    image: serviceImage,
    imageAlt: z.string().trim().max(300).optional(),
    value: z.string().trim().max(120).optional(),
    label: z.string().trim().max(200).optional(),
    question: z.string().trim().max(500).optional(),
    answer: z.string().trim().max(5000).optional(),
    step: z.number().int().min(0).optional(),
  })
  .strict();

const faqSchema = z
  .object({
    question: z.string().trim().min(1).max(500),
    answer: z.string().trim().min(1).max(5000),
  })
  .strict();

const statSchema = z
  .object({
    value: z.string().trim().min(1).max(120),
    label: z.string().trim().min(1).max(200),
    description: z.string().trim().max(500).optional(),
  })
  .strict();

export const serviceSectionSchema = z
  .object({
    _id: z.string().optional(),
    type: z.enum(SERVICE_SECTION_TYPES),
    heading: z.string().trim().max(300).default(''),
    subtitle: z.string().trim().max(300).default(''),
    description: z.string().trim().max(5000).default(''),
    image: serviceImage,
    imageAlt: z.string().trim().max(300).default(''),
    imagePosition: z.enum(['left', 'right']).default('right'),
    layout: z.enum(['default', 'split', 'grid', 'timeline', 'centered', 'cards']).default('default'),
    align: z.enum(['left', 'center']).default('left'),
    background: z.enum(['default', 'surface', 'navy', 'brand']).default('default'),
    visible: z.boolean().default(true),
    order: z.number().int().min(0).default(0),
    items: z.array(sectionItemSchema).max(50).default([]),
    faqs: z.array(faqSchema).max(50).default([]),
    stats: z.array(statSchema).max(20).default([]),
    cta: ctaSchema.optional(),
    backgroundImage: serviceImage,
    richText: z.string().max(50000).default(''),
  })
  .strict();

const seoSchema = z
  .object({
    metaTitle: z.string().trim().max(120).optional(),
    metaDescription: z.string().trim().max(320).optional(),
    canonicalUrl: httpUrl.optional(),
    robotsIndex: z.boolean().optional(),
    robotsFollow: z.boolean().optional(),
    ogTitle: z.string().trim().max(120).optional(),
    ogDescription: z.string().trim().max(320).optional(),
    ogImage: httpUrl.optional(),
    twitterTitle: z.string().trim().max(120).optional(),
    twitterDescription: z.string().trim().max(320).optional(),
    twitterImage: httpUrl.optional(),
    focusKeyword: z.string().trim().max(100).optional(),
    secondaryKeywords: z.array(z.string().trim().max(100)).max(20).optional(),
    schemaType: z.string().trim().max(80).optional(),
    schemaData: z.record(z.unknown()).optional(),
    imageAlt: z.string().trim().max(300).optional(),
  })
  .strict();

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const serviceCreateBody = z
  .object({
    title: z.string().trim().min(2).max(200),
    slug: slug.optional(),
    shortDescription: z.string().trim().max(500).optional(),
    heroSubtitle: z.string().trim().max(300).optional(),
    heroDescription: z.string().trim().max(5000).optional(),
    heroImage: serviceImage,
    heroImageAlt: z.string().trim().max(300).optional(),
    category: objectId.nullable().optional(),
    template: z.enum(SERVICE_TEMPLATES).optional(),
    designSettings: z
      .object({
        accentColor: z.string().trim().max(20).optional(),
        heroLayout: z.enum(['split', 'centered', 'minimal']).optional(),
      })
      .strict()
      .optional(),
    sections: z.array(serviceSectionSchema).max(100).optional(),
    primaryCTA: ctaSchema.optional(),
    secondaryCTA: ctaSchema.optional(),
    relatedServices: z.array(objectId).max(20).optional(),
    isFeatured: z.boolean().optional(),
    showInNavbar: z.boolean().optional(),
    displayOrder: z.number().int().min(0).optional(),
    status: z.enum(['draft', 'published', 'archived']).optional(),
    seo: seoSchema.optional(),
  })
  .strict();

export const servicePatchBody = serviceCreateBody.partial().strict();

export const serviceSectionsBody = z
  .object({ sections: z.array(serviceSectionSchema).max(100) })
  .strict();

export const serviceStatusBody = z
  .object({ status: z.enum(['draft', 'published', 'archived']) })
  .strict();

export const serviceReorderBody = z
  .object({
    items: z
      .array(z.object({ id: objectId, displayOrder: z.number().int().min(0) }).strict())
      .min(1)
      .max(500),
  })
  .strict();

export const serviceListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  status: z.enum(['draft', 'published', 'archived', 'all']).optional(),
  category: objectId.optional(),
  template: z.enum(SERVICE_TEMPLATES).optional(),
  featured: z.enum(['true', 'false']).optional(),
  sort: z.enum(['displayOrder', 'title', 'updatedAt', 'createdAt']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

export const publicServiceListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  category: z.string().trim().max(200).optional(),
  featured: z.enum(['true', 'false']).optional(),
});

export const serviceIdParam = z.object({ id: objectId });
export const serviceSlugParam = z.object({
  slug: z.string().trim().min(2).max(200),
});

export const categoryCreateBody = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: slug.optional(),
    description: z.string().trim().max(500).optional(),
    icon: z.string().trim().max(80).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    displayOrder: z.number().int().min(0).optional(),
  })
  .strict();

export const categoryPatchBody = categoryCreateBody.partial().strict();
export const categoryIdParam = z.object({ id: objectId });

export const servicesSettingsBody = z
  .object({
    heroHeading: z.string().trim().max(300).optional(),
    heroDescription: z.string().trim().max(1000).optional(),
    heroImage: serviceImage,
    heroImageAlt: z.string().trim().max(300).optional(),
    showCategoryFilter: z.boolean().optional(),
    pageSEO: seoSchema.optional(),
  })
  .strict();
