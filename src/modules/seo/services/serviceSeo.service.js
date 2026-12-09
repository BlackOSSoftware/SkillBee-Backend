import sanitizeHtml from 'sanitize-html';
import { Service } from '../../../models/Service.js';
import { AppError } from '../../../utils/AppError.js';
import { absoluteUrl, validateHttpUrl } from '../utils/seoPaths.js';
import { getSettingsCached } from './seoSettings.service.js';
import { invalidatePublicCaches, uniqueSlug } from '../../services/services/service.service.js';

function clean(text, max) {
  return sanitizeHtml(String(text || ''), { allowedTags: [], allowedAttributes: {} })
    .trim()
    .slice(0, max);
}

function heroImageUrl(service) {
  const img = service.heroImage;
  if (!img) return '';
  if (typeof img === 'string') return img;
  return img.secureUrl || '';
}

export function mapServiceSeoResponse(service, settings) {
  const seo = service.seo?.toObject?.() || service.seo || {};
  const path = `/services/${service.slug}`;
  return {
    serviceId: service._id.toString(),
    title: service.title,
    slug: service.slug,
    status: service.status,
    publicPath: path,
    seoTitle: seo.metaTitle || '',
    metaDescription: seo.metaDescription || '',
    canonicalUrl: seo.canonicalUrl || absoluteUrl(settings?.siteUrl, path),
    robotsIndex: seo.robotsIndex !== false,
    robotsFollow: seo.robotsFollow !== false,
    ogTitle: seo.ogTitle || '',
    ogDescription: seo.ogDescription || '',
    ogImage: seo.ogImage || heroImageUrl(service),
    twitterTitle: seo.twitterTitle || '',
    twitterDescription: seo.twitterDescription || '',
    twitterImage: seo.twitterImage || '',
    focusKeyword: seo.focusKeyword || '',
    secondaryKeywords: seo.secondaryKeywords || [],
    schemaType: seo.schemaType || 'Service',
    schemaData: seo.schemaData || {},
    imageAlt: seo.imageAlt || service.heroImageAlt || '',
  };
}

export async function getServiceSeo(serviceId) {
  const service = await Service.findOne({ _id: serviceId, deletedAt: null });
  if (!service) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const settings = await getSettingsCached();
  return mapServiceSeoResponse(service, settings);
}

export async function updateServiceSeo(req, serviceId, input) {
  const service = await Service.findOne({ _id: serviceId, deletedAt: null });
  if (!service) throw new AppError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const settings = await getSettingsCached();

  const seo = { ...(service.seo?.toObject?.() || service.seo || {}) };

  if (input.seoTitle !== undefined) seo.metaTitle = clean(input.seoTitle, 120);
  if (input.metaTitle !== undefined) seo.metaTitle = clean(input.metaTitle, 120);
  if (input.metaDescription !== undefined) seo.metaDescription = clean(input.metaDescription, 320);
  if (input.robotsIndex !== undefined) seo.robotsIndex = Boolean(input.robotsIndex);
  if (input.robotsFollow !== undefined) seo.robotsFollow = Boolean(input.robotsFollow);
  if (input.ogTitle !== undefined) seo.ogTitle = clean(input.ogTitle, 120);
  if (input.ogDescription !== undefined) seo.ogDescription = clean(input.ogDescription, 320);
  if (input.ogImage !== undefined) {
    if (input.ogImage && !validateHttpUrl(input.ogImage)) {
      throw new AppError('Invalid OG image URL', 400, 'INVALID_OG_IMAGE');
    }
    seo.ogImage = clean(input.ogImage, 1000);
  }
  if (input.twitterTitle !== undefined) seo.twitterTitle = clean(input.twitterTitle, 120);
  if (input.twitterDescription !== undefined) seo.twitterDescription = clean(input.twitterDescription, 320);
  if (input.twitterImage !== undefined) {
    if (input.twitterImage && !validateHttpUrl(input.twitterImage)) {
      throw new AppError('Invalid Twitter image URL', 400, 'INVALID_TWITTER_IMAGE');
    }
    seo.twitterImage = clean(input.twitterImage, 1000);
  }
  if (input.focusKeyword !== undefined) seo.focusKeyword = clean(input.focusKeyword, 100);
  if (input.secondaryKeywords !== undefined) {
    seo.secondaryKeywords = (input.secondaryKeywords || [])
      .map((k) => clean(k, 100))
      .filter(Boolean)
      .slice(0, 20);
  }
  if (input.schemaType !== undefined) seo.schemaType = clean(input.schemaType, 80) || 'Service';
  if (input.schemaData !== undefined) seo.schemaData = input.schemaData || {};
  if (input.imageAlt !== undefined) seo.imageAlt = clean(input.imageAlt, 300);

  if (input.slug !== undefined) {
    const nextSlug = await uniqueSlug(input.slug, service._id);
    service.slug = nextSlug;
  }

  const path = `/services/${service.slug}`;
  if (input.canonicalUrl) {
    if (!validateHttpUrl(input.canonicalUrl)) {
      throw new AppError('Invalid canonical URL', 400, 'INVALID_CANONICAL');
    }
    seo.canonicalUrl = clean(input.canonicalUrl, 1000);
  } else {
    seo.canonicalUrl = absoluteUrl(settings.siteUrl, path);
  }

  service.seo = seo;
  service.updatedBy = req.user._id;
  try {
    await service.save();
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError('Slug already in use', 409, 'DUPLICATE_SLUG');
    }
    throw err;
  }

  await invalidatePublicCaches();
  return mapServiceSeoResponse(service, settings);
}
