/**
 * Seed script — creates the initial "Computerized System Validations" service
 * with all business-supplied content, plus a Pharma & Life Sciences category.
 * Idempotent: skips if the slug already exists.
 *
 * Usage: node src/scripts/seed-services.js
 */
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Service } from '../models/Service.js';
import { ServiceCategory } from '../models/ServiceCategory.js';
import { ServicesPageSettings } from '../models/ServicesPageSettings.js';

const SLUG = 'computerized-system-validations';

const SECTIONS = [
  {
    type: 'features',
    heading: 'Complete Validation Excellence',
    description:
      'Our validation services meet FDA, EMA, and ICH guidelines, supporting laboratories in maintaining high standards of quality and compliance.',
    layout: 'cards',
    items: [
      {
        icon: 'award',
        title: 'Industry Leadership',
        description:
          'Our validation services meet FDA, EMA, and ICH guidelines, supporting laboratories in maintaining high standards of quality and compliance. Our team delivers validation protocols designed to support regulatory expectations and operational efficiency.',
      },
      {
        icon: 'headset',
        title: 'End-to-End Support',
        description:
          'From initial risk assessment through final documentation, our team provides comprehensive validation support. We help ensure critical systems meet applicable requirements while minimizing production disruptions.',
      },
    ],
  },
  {
    type: 'services-grid',
    heading: 'Our Core Validation Services',
    description:
      'Comprehensive validation solutions covering the full lifecycle of pharmaceutical manufacturing and laboratory operations.',
    layout: 'grid',
    items: [
      {
        icon: 'settings',
        title: 'Process Validation',
        description: 'Manufacturing process qualification and continued process verification.',
        link: '/services/computerized-system-validations#process-validation',
        linkText: 'Learn more',
      },
      {
        icon: 'flask',
        title: 'Analytical Method',
        description: 'Method development, qualification and transfer validation.',
        link: '/services/computerized-system-validations#analytical-method-validation',
        linkText: 'Learn more',
      },
      {
        icon: 'sparkles',
        title: 'Cleaning Validation',
        description: 'Equipment cleaning procedures and residue analysis protocols.',
        link: '/services/computerized-system-validations#cleaning-validation',
        linkText: 'Learn more',
      },
      {
        icon: 'monitor',
        title: 'CSV Services',
        description:
          'Software validation and electronic records compliance support, including 21 CFR Part 11 where applicable.',
        link: '/services/computerized-system-validations#computerized-system-validation',
        linkText: 'Learn more',
      },
    ],
  },
  {
    type: 'process',
    heading: 'Process Validation',
    subtitle: 'A structured three-stage approach',
    layout: 'timeline',
    items: [
      {
        step: 1,
        icon: 'draft',
        title: 'Process Design',
        description:
          'Define the commercial manufacturing process based on development knowledge and scale-up studies.',
      },
      {
        step: 2,
        icon: 'check-circle',
        title: 'Process Qualification',
        description:
          'Confirm process design through Installation Qualification, Operational Qualification and Performance Qualification.',
      },
      {
        step: 3,
        icon: 'refresh',
        title: 'Continued Verification',
        description:
          'Ongoing assurance that the process remains in a state of control during routine production.',
      },
    ],
  },
  {
    type: 'text-image',
    heading: 'Analytical Method Validation',
    subtitle: 'Precision You Can Trust',
    description:
      'Our analytical method validation services establish documented evidence that testing methods are suitable for their intended purpose. From HPLC and GC methods to microbiological assays and dissolution testing, we provide validation protocols and reports supporting regulatory expectations. Use applicable ICH Q2 guidelines.',
    imagePosition: 'right',
  },
  {
    type: 'checklist',
    heading: 'What We Evaluate',
    description: 'Every method validation is scoped against the parameters that matter for your product and regulatory requirements.',
    items: [
      { title: 'Specificity' },
      { title: 'Linearity' },
      { title: 'Accuracy' },
      { title: 'Precision' },
      { title: 'Range' },
      { title: 'Detection limits' },
      { title: 'Robustness' },
    ],
  },
  {
    type: 'icon-grid',
    heading: 'Method Validation Support',
    layout: 'cards',
    items: [
      {
        icon: 'edit',
        title: 'Method Development',
        description: 'Protocol design and optimization for your analytical methods.',
        bullets: ['Protocol design and optimization', 'Instrument qualification support', 'Reference standard qualification'],
      },
      {
        icon: 'play',
        title: 'Validation Execution',
        description: 'Complete, documented execution of validation studies.',
        bullets: ['Complete parameter testing', 'Statistical analysis and trending', 'Comprehensive reporting'],
      },
      {
        icon: 'share',
        title: 'Transfer Services',
        description: 'Seamless method transfer across sites and laboratories.',
        bullets: ['Multi-site method transfer', 'Comparative testing protocols', 'Training and documentation'],
      },
    ],
  },
  {
    type: 'columns',
    heading: 'Labeling & Registration Support Services',
    layout: 'cards',
    items: [
      {
        icon: 'file-text',
        title: 'Labeling Compliance',
        description:
          'We provide review and approval support for product labeling, package inserts and promotional materials to help ensure regulatory compliance across markets.',
        bullets: ['Label content review', 'Artwork verification', 'Multi-market harmonization'],
      },
      {
        icon: 'folder',
        title: 'Product Registration',
        description:
          'We offer documentation and regulatory support for initial product registrations.',
        bullets: ['Application preparation', 'Authority liaison', 'Query management'],
      },
      {
        icon: 'refresh',
        title: 'Renewals & Variations',
        description:
          'We support license renewals and product variations to help maintain continuous market presence.',
        bullets: ['Renewal coordination', 'Variation submissions', 'Timeline management'],
      },
    ],
  },
  {
    type: 'text-image',
    heading: 'Cleaning Validation Services',
    subtitle: 'Prevent Cross-Contamination',
    description:
      'Effective cleaning validation helps prevent product cross-contamination and supports patient safety. Our experts develop scientifically sound cleaning validation programs demonstrating that cleaning procedures consistently remove residues to established acceptance limits.',
    imagePosition: 'left',
  },
  {
    type: 'icon-grid',
    heading: 'Cleaning Validation Approach',
    layout: 'grid',
    items: [
      {
        icon: 'search',
        title: 'Residue Identification',
        description: 'Establish worst-case products and critical cleaning parameters.',
      },
      {
        icon: 'target',
        title: 'Acceptance Criteria',
        description: 'Establish scientifically justified residue limits and acceptance criteria.',
      },
      {
        icon: 'file',
        title: 'Protocol Development',
        description: 'Develop cleaning validation protocols tailored to your facility.',
      },
      {
        icon: 'check',
        title: 'Validation Execution',
        description: 'Execute validation studies and document results.',
      },
    ],
  },
  {
    type: 'text-image',
    heading: 'Computerized System Validation',
    subtitle: 'Data Integrity Assurance',
    description:
      'Computerized system validation is essential for maintaining data integrity and supporting regulatory compliance in digital laboratory environments. We follow applicable GAMP 5 principles and 21 CFR Part 11 requirements, using a risk-based approach focused on critical systems and data integrity.',
    imagePosition: 'right',
  },
  {
    type: 'icon-grid',
    heading: 'Systems We Validate',
    layout: 'grid',
    items: [
      {
        icon: 'database',
        title: 'LIMS',
        description: 'Laboratory Information Management Systems.',
      },
      {
        icon: 'activity',
        title: 'CDS',
        description: 'Chromatography Data Systems.',
      },
      {
        icon: 'clipboard',
        title: 'Electronic Batch Records',
        description: 'Digital batch documentation and execution systems.',
      },
      {
        icon: 'cpu',
        title: 'MES',
        description: 'Manufacturing Execution Systems.',
      },
    ],
  },
  {
    type: 'icon-grid',
    heading: 'Critical Utility System Validation',
    subtitle: 'HVAC, Compressed Air & Water Systems',
    description:
      'Critical utility systems require rigorous validation to help ensure they consistently deliver the required quality for pharmaceutical manufacturing.',
    layout: 'cards',
    items: [
      {
        icon: 'wind',
        title: 'HVAC Validation',
        description: 'Support validation of heating, ventilation and air conditioning systems.',
      },
      {
        icon: 'gauge',
        title: 'Compressed Air Validation',
        description: 'Support qualification and validation of compressed air systems.',
      },
      {
        icon: 'droplet',
        title: 'Water System Validation',
        description: 'Support validation of Purified Water (PW) and Water for Injection (WFI) systems.',
      },
    ],
  },
  {
    type: 'columns',
    heading: 'Clinical Trial Application Support',
    layout: 'cards',
    items: [
      {
        icon: 'file-text',
        title: 'Clinical Trial Application Documentation',
        description:
          'Preparation and review support for clinical trial applications and related regulatory documentation.',
      },
      {
        icon: 'edit',
        title: 'Protocol Amendments',
        description:
          'Support for protocol amendment documentation, submission preparation and regulatory correspondence.',
      },
      {
        icon: 'shield',
        title: 'Safety Reporting Support',
        description:
          'Assistance with safety reporting documentation and processes required for clinical studies.',
      },
    ],
  },
  {
    type: 'features',
    heading: 'Why Choose SkillBee',
    layout: 'cards',
    items: [
      {
        icon: 'award',
        title: 'Deep Expertise',
        description:
          'Experience across relevant regulatory jurisdictions and therapeutic areas.',
      },
      {
        icon: 'trending-up',
        title: 'Proven Track Record',
        description:
          'We support clients with regulatory submissions and compliance activities, guided by documented experience.',
      },
      {
        icon: 'users',
        title: 'Strategic Partnership',
        description:
          'A collaborative approach aligned with client requirements and business objectives.',
      },
    ],
  },
];

async function main() {
  await mongoose.connect(env.MONGODB_URI);
  console.log('Connected to MongoDB');

  // Category
  let category = await ServiceCategory.findOne({ slug: 'pharma-life-sciences' });
  if (!category) {
    category = await ServiceCategory.create({
      name: 'Pharma & Life Sciences',
      slug: 'pharma-life-sciences',
      description: 'Validation, compliance and regulatory services for pharmaceutical and life science organizations.',
      displayOrder: 1,
      status: 'active',
    });
    console.log('Created category:', category.name);
  }

  // Services page settings
  const settingsExists = await ServicesPageSettings.findOne({ key: 'default' });
  if (!settingsExists) {
    await ServicesPageSettings.create({
      key: 'default',
      heroHeading: 'Our Services',
      heroDescription:
        'Professional validation, compliance and career services for pharmaceutical, biotech and clinical research organizations.',
    });
    console.log('Created services page settings');
  }

  // Service
  const existing = await Service.findOne({ slug: SLUG });
  if (existing) {
    console.log(`Service "${SLUG}" already exists — skipping.`);
  } else {
    await Service.create({
      title: 'Computerized System Validations',
      slug: SLUG,
      shortDescription:
        'End-to-end validation services for pharmaceutical, biotech and clinical laboratories — regulatory compliance, data integrity and audit readiness.',
      heroSubtitle: 'Pharmaceutical Validation Consulting Services',
      heroDescription:
        'Ensure regulatory compliance and operational excellence with our comprehensive validation solutions, designed specifically for pharmaceutical, biotech, and clinical laboratories.\n\nWe provide end-to-end validation services that align with global regulatory standards, ensuring your systems, processes, and instruments perform reliably and consistently.\n\nOur expert team helps mitigate risk, maintain data integrity, and achieve audit readiness while optimizing efficiency.',
      category: category._id,
      template: 'healthcare',
      designSettings: { heroLayout: 'split' },
      sections: SECTIONS.map((s, i) => ({ ...s, order: i, visible: true })),
      primaryCTA: { text: 'Apply Now', url: '/contact', style: 'primary' },
      secondaryCTA: { text: 'Explore Services', url: '/services', style: 'secondary' },
      isFeatured: true,
      showInNavbar: true,
      displayOrder: 1,
      status: 'published',
      publishedAt: new Date(),
      seo: {
        metaTitle: 'Computerized System Validation Services | SkillBee Solution',
        metaDescription:
          'Pharmaceutical validation consulting — CSV, process validation, analytical method validation, cleaning validation and utility systems for regulated labs.',
        focusKeyword: 'computerized system validation',
        secondaryKeywords: ['CSV services', 'pharmaceutical validation', 'GAMP 5', '21 CFR Part 11', 'cleaning validation'],
        schemaType: 'Service',
      },
    });
    console.log('Created service:', SLUG);
  }

  await mongoose.disconnect();
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
