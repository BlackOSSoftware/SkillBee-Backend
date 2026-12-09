/**
 * Seed script — populates the full SkillBee services catalog.
 * Creates categories and ~20 published services with complete content,
 * distinct templates and per-service SEO. Idempotent: skips existing slugs.
 *
 * Usage: node src/scripts/seed-services-catalog.js
 */
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Service } from '../models/Service.js';
import { ServiceCategory } from '../models/ServiceCategory.js';
import { CATALOG_PART1 } from './data/serviceCatalog1.js';
import { CATALOG_PART2 } from './data/serviceCatalog2.js';

const CATALOG = [...CATALOG_PART1, ...CATALOG_PART2];

const CATEGORIES = [
  {
    name: 'Pharmaceutical Validation',
    slug: 'pharmaceutical-validation',
    description: 'Process, analytical, cleaning and utility validation services for regulated manufacturing.',
    displayOrder: 2,
  },
  {
    name: 'Regulatory & Compliance',
    slug: 'regulatory-compliance',
    description: 'Regulatory affairs, GMP compliance, quality assurance and documentation services.',
    displayOrder: 3,
  },
  {
    name: 'Clinical & Technical Services',
    slug: 'clinical-technical-services',
    description: 'Clinical trial support, data integrity, laboratory systems and audit readiness services.',
    displayOrder: 4,
  },
];

async function ensureCategories() {
  const map = {};
  for (const cat of CATEGORIES) {
    let doc = await ServiceCategory.findOne({ slug: cat.slug });
    if (!doc) {
      doc = await ServiceCategory.create({ ...cat, status: 'active' });
      console.log('Created category:', doc.name);
    }
    map[cat.slug] = doc._id;
  }
  return map;
}

async function main() {
  await mongoose.connect(env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const categoryMap = await ensureCategories();
  const created = [];

  for (const svc of CATALOG) {
    const exists = await Service.findOne({ slug: svc.slug });
    if (exists) {
      console.log(`Skip (exists): ${svc.slug}`);
      continue;
    }

    const categoryId = categoryMap[svc.category];
    if (!categoryId) {
      console.warn(`No category for ${svc.category} — skipping ${svc.slug}`);
      continue;
    }

    await Service.create({
      title: svc.title,
      slug: svc.slug,
      shortDescription: svc.shortDescription,
      heroSubtitle: svc.heroSubtitle,
      heroDescription: svc.heroDescription,
      category: categoryId,
      template: svc.template,
      designSettings: { heroLayout: 'split' },
      sections: svc.sections.map((s, i) => ({ ...s, order: i, visible: true })),
      primaryCTA: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      secondaryCTA: { text: 'Explore Services', url: '/services', style: 'secondary' },
      isFeatured: Boolean(svc.isFeatured),
      showInNavbar: Boolean(svc.showInNavbar),
      displayOrder: svc.displayOrder,
      status: 'published',
      publishedAt: new Date(),
      seo: svc.seo,
    });
    created.push(svc.slug);
    console.log(`Created: ${svc.slug} [${svc.template}]`);
  }

  // Related services: link each service to up to 3 others in the same category.
  const allServices = await Service.find({ deletedAt: null, status: 'published' })
    .select('slug category relatedServices')
    .lean();
  const byCategory = {};
  for (const s of allServices) {
    const key = s.category?.toString();
    if (!key) continue;
    (byCategory[key] ||= []).push(s);
  }
  for (const s of allServices) {
    const peers = (byCategory[s.category?.toString()] || []).filter((p) => p.slug !== s.slug);
    if (!peers.length) continue;
    const related = peers.slice(0, 3).map((p) => p._id);
    await Service.updateOne({ _id: s._id }, { $set: { relatedServices: related } });
  }
  console.log('Related services linked.');

  await mongoose.disconnect();
  console.log(`Done. Created ${created.length} services.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
