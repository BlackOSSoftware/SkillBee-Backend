/**
 * Service catalog seed data — part 1.
 * Pharmaceutical Validation + Regulatory & Compliance services.
 * Content is original professional copy written for SkillBee Solution.
 */

export const CATALOG_PART1 = [
  // ------------------------------------------------------------------
  // PHARMACEUTICAL VALIDATION
  // ------------------------------------------------------------------
  {
    slug: 'process-validation',
    title: 'Process Validation',
    category: 'pharmaceutical-validation',
    template: 'process',
    displayOrder: 2,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Stage-based process validation support — from process design through qualification and continued process verification for regulated manufacturing.',
    heroDescription:
      'Process validation demonstrates that a manufacturing process consistently produces product meeting its predetermined specifications. Our consultants support the full validation lifecycle — process design review, Installation, Operational and Performance Qualification (IQ/OQ/PQ), and Continued Process Verification (CPV) — aligned with current regulatory expectations including FDA Process Validation guidance and EU GMP Annex 15.',
    sections: [
      {
        type: 'features',
        heading: 'Validation Lifecycle Support',
        description:
          'We support each stage of the process validation lifecycle with documentation that stands up to regulatory scrutiny.',
        layout: 'cards',
        items: [
          { icon: 'draft', title: 'Process Design Review', description: 'Assessment of process understanding, critical process parameters and the validation master plan.' },
          { icon: 'check-circle', title: 'Process Qualification', description: 'IQ/OQ/PQ protocol design, execution support and report compilation for commercial-scale processes.' },
          { icon: 'refresh', title: 'Continued Process Verification', description: 'Ongoing monitoring strategies, control charts and annual product quality reviews aligned with CPV expectations.' },
          { icon: 'shield', title: 'Scale-Up & Tech Transfer', description: 'Validation strategy for technology transfer between development, pilot and commercial sites.' },
        ],
      },
      {
        type: 'process',
        heading: 'Our Approach',
        subtitle: 'A structured, risk-based methodology',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'Gap Assessment', description: 'Review of existing documentation, equipment qualification status and process knowledge to identify validation gaps.' },
          { step: 2, icon: 'edit', title: 'Protocol Design', description: 'Development of validation protocols with justified acceptance criteria based on product and process knowledge.' },
          { step: 3, icon: 'play', title: 'Execution Support', description: 'On-site or remote support during protocol execution, deviation management and data review.' },
          { step: 4, icon: 'file-text', title: 'Reporting & Closure', description: 'Compilation of validation reports, summary of results and recommendations for continued verification.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'What We Review',
        description: 'Typical scope elements assessed during a process validation engagement.',
        items: [
          { title: 'Process flow and unit operations' },
          { title: 'Critical quality attributes (CQAs)' },
          { title: 'Critical process parameters (CPPs)' },
          { title: 'Equipment qualification status' },
          { title: 'Raw material and supplier controls' },
          { title: 'In-process controls and specifications' },
          { title: 'Cleaning and changeover requirements' },
          { title: 'Stability-indicating process parameters' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'When should process validation begin?', answer: 'Validation planning should start during process development, with the validation master plan drafted before pivotal clinical or registration batches. Early engagement reduces rework and accelerates approvals.' },
          { question: 'Do you support both small-molecule and biologics processes?', answer: 'Yes. Our consultants have supported validation programs across oral solids, sterile products, APIs and biological manufacturing environments, adapting the approach to the product and regulatory pathway.' },
          { question: 'Can you work alongside our internal validation team?', answer: 'Absolutely. We frequently act as an extension of internal QA and validation teams — providing protocols, reviewing execution data and mentoring staff through the process.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Ready to strengthen your process validation program?',
        description: 'Discuss your validation requirements with our consultants.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Process Validation Services | SkillBee Solution',
      metaDescription: 'Process validation consulting for pharmaceutical manufacturers — IQ/OQ/PQ, continued process verification and scale-up support aligned with FDA and EU GMP expectations.',
      focusKeyword: 'process validation services',
      secondaryKeywords: ['IQ OQ PQ', 'continued process verification', 'pharmaceutical process validation', 'validation master plan'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'analytical-method-validation',
    title: 'Analytical Method Validation',
    category: 'pharmaceutical-validation',
    template: 'healthcare',
    displayOrder: 3,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Validation of analytical procedures for release and stability testing — ICH Q2 aligned protocols, execution support and regulatory-ready reports.',
    heroDescription:
      'Analytical methods underpin every release and stability decision in a regulated laboratory. We develop and execute method validation protocols aligned with ICH Q2(R2) and relevant pharmacopoeial requirements — covering specificity, linearity, accuracy, precision, range, detection and quantitation limits, and robustness — with complete documentation suitable for regulatory submission.',
    sections: [
      {
        type: 'text-image',
        heading: 'Validation Built on Scientific Rigor',
        subtitle: 'ICH Q2 aligned methodology',
        description:
          'Every validation protocol is designed around the intended use of the method, the product matrix and the applicable regulatory expectations. We justify each parameter and acceptance criterion rather than applying generic templates.',
        imagePosition: 'right',
      },
      {
        type: 'services-grid',
        heading: 'Validation Services We Provide',
        description: 'End-to-end analytical validation support for QC laboratories.',
        layout: 'grid',
        items: [
          { icon: 'flask', title: 'Method Validation Protocols', description: 'Protocol design, parameter justification and acceptance criteria for compendial and in-house methods.', link: '/contact', linkText: 'Discuss your method' },
          { icon: 'play', title: 'Execution & Data Review', description: 'Hands-on or remote support during validation runs, including out-of-trend investigation and statistical evaluation.', link: '/contact', linkText: 'Get support' },
          { icon: 'share', title: 'Method Transfer & Verification', description: 'Transfer protocols, comparative testing and verification programs for multi-site laboratories.', link: '/contact', linkText: 'Plan a transfer' },
          { icon: 'file-text', title: 'Regulatory Submission Support', description: 'Validation summaries and module-ready documentation for CTD and dossier submissions.', link: '/contact', linkText: 'Learn more' },
        ],
      },
      {
        type: 'icon-grid',
        heading: 'Techniques We Commonly Validate',
        layout: 'cards',
        items: [
          { icon: 'activity', title: 'Chromatography', description: 'HPLC, UHPLC, GC and related impurity, assay and dissolution methods.' },
          { icon: 'droplet', title: 'Spectroscopy', description: 'UV-Vis, IR, NIR and dissolution spectroscopy methods.' },
          { icon: 'target', title: 'Physicochemical Tests', description: 'pH, osmolality, viscosity, particle size and related compendial procedures.' },
          { icon: 'shield', title: 'Microbiology', description: 'Sterility, endotoxin, bioburden and preservative efficacy test validation.' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you validate methods for both release and stability testing?', answer: 'Yes. We design protocols specific to the method purpose — release, stability-indicating or in-process — since the parameter set and acceptance criteria differ between them.' },
          { question: 'Can you support legacy methods that lack full validation data?', answer: 'Yes. We can perform gap assessments, design retrospective validation or verification strategies, and help you bring legacy methods into a compliant state.' },
          { question: 'Do you provide on-site execution support?', answer: 'We offer remote protocol design and data review as standard, with on-site execution support available for complex methods or audit preparation.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Ensure your analytical methods are validation-ready.',
        description: 'Talk to our validation consultants about your method portfolio.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Analytical Method Validation Services | SkillBee Solution',
      metaDescription: 'ICH Q2 aligned analytical method validation — protocol design, execution support, method transfer and regulatory documentation for QC laboratories.',
      focusKeyword: 'analytical method validation',
      secondaryKeywords: ['ICH Q2', 'method validation protocol', 'HPLC validation', 'method transfer', 'stability indicating method'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'cleaning-validation',
    title: 'Cleaning Validation',
    category: 'pharmaceutical-validation',
    template: 'corporate',
    displayOrder: 4,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Science-based cleaning validation programs — residue limit justification, protocol design, execution support and ongoing verification.',
    heroDescription:
      'Cleaning validation demonstrates that your cleaning procedures consistently reduce residues to acceptable levels and prevent cross-contamination between products. We develop risk-based cleaning validation programs covering worst-case product selection, scientifically justified acceptance criteria, swab recovery studies and complete documentation aligned with FDA and EU GMP expectations.',
    sections: [
      {
        type: 'features',
        heading: 'Complete Cleaning Validation Programs',
        description: 'From risk assessment through ongoing verification, we cover the full cleaning validation lifecycle.',
        layout: 'cards',
        items: [
          { icon: 'search', title: 'Risk Assessment & Grouping', description: 'Worst-case product identification, matrix grouping and bracketing strategies based on toxicity and solubility.' },
          { icon: 'target', title: 'Acceptance Criteria Justification', description: 'Residue limits derived from health-based exposure limits, MACO calculations or compendial approaches.' },
          { icon: 'edit', title: 'Protocol & Procedure Design', description: 'Cleaning validation protocols, sampling plans and visual inspection acceptance criteria.' },
          { icon: 'check-circle', title: 'Verification & Revalidation', description: 'Periodic verification programs, change control support and revalidation after significant changes.' },
        ],
      },
      {
        type: 'process',
        heading: 'Our Methodology',
        subtitle: 'Risk-based and science-driven',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'Product & Equipment Review', description: 'Inventory of products, equipment train configuration and cleaning procedures to define the validation scope.' },
          { step: 2, icon: 'target', title: 'Limit Derivation', description: 'Calculation of acceptable residue limits using PDE, HBEL or MACO approaches with documented justification.' },
          { step: 3, icon: 'edit', title: 'Protocol Development', description: 'Sampling locations, methods, number of runs and acceptance criteria defined in a review-ready protocol.' },
          { step: 4, icon: 'file-text', title: 'Execution & Reporting', description: 'Support during sampling and analysis, investigation of excursions and final validation report.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Scope Elements We Address',
        description: 'Typical deliverables within a cleaning validation engagement.',
        items: [
          { title: 'Worst-case product justification' },
          { title: 'Swab recovery studies' },
          { title: 'Carryover calculations' },
          { title: 'Visual inspection criteria' },
          { title: 'Hold-time studies' },
          { title: 'Dedicated vs shared equipment assessment' },
          { title: 'Cleaning agent compatibility' },
          { title: 'Revalidation triggers and schedule' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'How do you set cleaning acceptance limits?', answer: 'We use a risk-based approach — typically health-based exposure limits (PDE/HBEL) or MACO calculations — combined with manufacturing batch sizes to derive scientifically justified limits, documented for regulatory review.' },
          { question: 'Do you support multi-product facilities?', answer: 'Yes. Grouping and bracketing strategies are a core part of our approach, allowing you to validate representative worst cases rather than every product individually.' },
          { question: 'What about products with dedicated equipment?', answer: 'Dedicated equipment may require verification rather than full validation. We assess the risk and recommend the appropriate level of documentation for each train.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Build a defensible cleaning validation program.',
        description: 'Our consultants can assess your current state and propose a pragmatic validation strategy.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Cleaning Validation Services | SkillBee Solution',
      metaDescription: 'Science-based cleaning validation for pharmaceutical facilities — residue limits, swab recovery, protocols, execution support and revalidation programs.',
      focusKeyword: 'cleaning validation services',
      secondaryKeywords: ['cleaning validation protocol', 'residue limits', 'swab recovery', 'MACO', 'cross-contamination prevention'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'equipment-qualification-iq-oq-pq',
    title: 'Equipment Qualification (IQ/OQ/PQ)',
    category: 'pharmaceutical-validation',
    template: 'process',
    displayOrder: 5,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Installation, Operational and Performance Qualification for manufacturing and laboratory equipment — protocol design, execution support and documentation.',
    heroDescription:
      'Equipment qualification establishes documented evidence that manufacturing and laboratory equipment is installed correctly, operates as intended and performs consistently within defined parameters. We support IQ, OQ and PQ activities for production equipment, utilities and laboratory instruments — from protocol design through execution support and final reports.',
    sections: [
      {
        type: 'process',
        heading: 'Qualification Lifecycle',
        subtitle: 'IQ → OQ → PQ',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'settings', title: 'Installation Qualification (IQ)', description: 'Verification of correct installation, utilities connection, documentation and calibration status against design specifications.' },
          { step: 2, icon: 'play', title: 'Operational Qualification (OQ)', description: 'Testing of equipment functions, alarms, interlocks and operating ranges under normal and challenge conditions.' },
          { step: 3, icon: 'check-circle', title: 'Performance Qualification (PQ)', description: 'Demonstration that equipment performs consistently under routine production conditions, including worst-case scenarios.' },
          { step: 4, icon: 'refresh', title: 'Requalification', description: 'Periodic and event-driven requalification strategies after changes, moves or major maintenance.' },
        ],
      },
      {
        type: 'features',
        heading: 'Equipment We Support',
        description: 'Qualification programs tailored to the equipment type and its impact on product quality.',
        layout: 'cards',
        items: [
          { icon: 'settings', title: 'Production Equipment', description: 'Tablets presses, encapsulators, filling lines, lyophilizers and packaging equipment.' },
          { icon: 'monitor', title: 'Laboratory Instruments', description: 'HPLC, GC, balances, dissolution testers and stability chambers.' },
          { icon: 'cpu', title: 'Automated Systems', description: 'SCADA, PLC-controlled equipment and networked production systems.' },
          { icon: 'wind', title: 'Process Utilities', description: 'HVAC, compressed air and water systems supporting qualified equipment.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Deliverables',
        description: 'Typical outputs of an equipment qualification engagement.',
        items: [
          { title: 'Qualification protocol(s)' },
          { title: 'IQ/OQ/PQ execution records' },
          { title: 'Deviation and investigation summaries' },
          { title: 'Qualification reports' },
          { title: 'Calibration and maintenance linkage' },
          { title: 'Requalification schedule' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Can you qualify equipment that is already in use?', answer: 'Yes. We regularly perform retrospective or gap-based qualification for legacy equipment, documenting the current state and addressing any deficiencies.' },
          { question: 'Do you support supplier qualification activities?', answer: 'We can review vendor qualification documentation and define the level of qualification required based on equipment criticality and supplier controls.' },
          { question: 'How do you handle computerized equipment?', answer: 'For systems with embedded software or network connectivity, we integrate CSV considerations into the qualification strategy, including GAMP 5 categorization where applicable.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Get your equipment qualification program on track.',
        description: 'Our consultants can assess your current qualification status and propose a practical plan.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Equipment Qualification IQ OQ PQ Services | SkillBee Solution',
      metaDescription: 'IQ, OQ and PQ qualification services for pharmaceutical manufacturing and laboratory equipment — protocols, execution support and requalification programs.',
      focusKeyword: 'equipment qualification IQ OQ PQ',
      secondaryKeywords: ['IQ OQ PQ', 'equipment validation', 'GMP qualification', 'requalification', 'laboratory instrument qualification'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'critical-utility-system-validation',
    title: 'Critical Utility System Validation',
    category: 'pharmaceutical-validation',
    template: 'corporate',
    displayOrder: 6,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Validation of HVAC, compressed air, water and other critical utility systems that directly impact product quality and patient safety.',
    heroDescription:
      'Critical utility systems — HVAC, compressed air, Purified Water, Water for Injection and related infrastructure — must consistently deliver the quality required for pharmaceutical manufacturing. We develop and support validation programs for these systems, including risk assessments, protocol design, execution support and ongoing monitoring strategies.',
    sections: [
      {
        type: 'services-grid',
        heading: 'Utility Systems We Validate',
        description: 'Focused validation programs for each critical utility system.',
        layout: 'grid',
        items: [
          { icon: 'wind', title: 'HVAC Systems', description: 'Air handling units, cleanroom pressure cascades, air change rates and environmental monitoring.', link: '/services/hvac-validation', linkText: 'HVAC validation' },
          { icon: 'gauge', title: 'Compressed Air', description: 'Oil-free air quality, dew point, particle and microbial monitoring for process and instrument air.', link: '/services/compressed-air-validation', linkText: 'Compressed air' },
          { icon: 'droplet', title: 'Water Systems', description: 'Purified Water and Water for Injection generation, distribution and storage validation.', link: '/services/water-system-validation-pw-wfi', linkText: 'Water systems' },
          { icon: 'settings', title: 'Steam & Other Utilities', description: 'Pure steam, nitrogen and specialty gas systems where applicable.', link: '/contact', linkText: 'Discuss requirements' },
        ],
      },
      {
        type: 'features',
        heading: 'Validation Approach',
        description: 'Risk-based validation aligned with system criticality and regulatory expectations.',
        layout: 'cards',
        items: [
          { icon: 'search', title: 'System Risk Assessment', description: 'Evaluation of system design, product contact and patient safety impact to define validation scope.' },
          { icon: 'edit', title: 'Protocol & Acceptance Criteria', description: 'Design of qualification protocols with justified limits for each critical parameter.' },
          { icon: 'play', title: 'Execution Support', description: 'Support during testing, data review and investigation of any out-of-limit results.' },
          { icon: 'refresh', title: 'Ongoing Monitoring', description: 'Trending strategies, alert and action limits, and periodic review recommendations.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Common Deliverables',
        description: 'What you receive at the end of a utility validation engagement.',
        items: [
          { title: 'System description and risk assessment' },
          { title: 'Validation/qualification protocols' },
          { title: 'Execution records and raw data summaries' },
          { title: 'Validation reports' },
          { title: 'Monitoring and trending plan' },
          { title: 'Requalification triggers' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'How do you determine the validation scope for a utility system?', answer: 'We assess the system design, its contact with product or product-contact surfaces, and the patient safety impact — then define a risk-based scope covering the parameters that matter.' },
          { question: 'Can you validate existing systems that were never formally validated?', answer: 'Yes. We perform gap assessments and develop pragmatic validation or qualification strategies for legacy systems, including retrospective documentation where appropriate.' },
          { question: 'Do you support multi-site utility validation?', answer: 'Yes. We can standardize protocols across sites while accommodating local system differences, which simplifies global compliance programs.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Ensure your utility systems are validation-ready.',
        description: 'Our consultants can review your current utility validation status and propose next steps.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Critical Utility System Validation | SkillBee Solution',
      metaDescription: 'Validation of HVAC, compressed air, water and other critical utility systems for pharmaceutical manufacturing — risk-based protocols and execution support.',
      focusKeyword: 'critical utility system validation',
      secondaryKeywords: ['HVAC validation', 'water system validation', 'compressed air validation', 'utility qualification', 'cleanroom validation'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'hvac-validation',
    title: 'HVAC Validation',
    category: 'pharmaceutical-validation',
    template: 'healthcare',
    displayOrder: 7,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'HVAC system qualification for pharmaceutical cleanrooms — airflow, pressure differentials, temperature, humidity and particulate monitoring.',
    heroDescription:
      'HVAC systems control the environmental conditions that protect product quality and patient safety in pharmaceutical manufacturing. We support HVAC qualification and validation — covering air change rates, pressure cascades, temperature and humidity control, particulate and viable monitoring — with protocols and documentation aligned with EU GMP Annex 1 and FDA aseptic processing expectations.',
    sections: [
      {
        type: 'text-image',
        heading: 'Environmental Control You Can Defend',
        subtitle: 'Cleanroom HVAC qualification',
        description:
          'A well-qualified HVAC system is the foundation of aseptic and controlled manufacturing. We help you demonstrate that your HVAC system consistently maintains the classified environment your processes require — under normal and challenge conditions.',
        imagePosition: 'right',
      },
      {
        type: 'icon-grid',
        heading: 'Parameters We Address',
        layout: 'grid',
        items: [
          { icon: 'wind', title: 'Airflow & Air Changes', description: 'Supply, exhaust and air change rate verification for each classified zone.' },
          { icon: 'gauge', title: 'Pressure Differentials', description: 'Cascade verification, door-open challenges and alarm set-point justification.' },
          { icon: 'activity', title: 'Temperature & Humidity', description: 'Mapping studies, control system verification and seasonal challenge testing.' },
          { icon: 'shield', title: 'Particulate & Viable Monitoring', description: 'Non-viable particle counts, settle plates and active air sampling integration.' },
        ],
      },
      {
        type: 'process',
        heading: 'Qualification Approach',
        subtitle: 'Structured and documented',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'System Review', description: 'Assessment of HVAC design, room classifications, product contact and regulatory requirements.' },
          { step: 2, icon: 'edit', title: 'Protocol Design', description: 'DQ/IQ/OQ/PQ protocols with justified acceptance criteria for each parameter.' },
          { step: 3, icon: 'play', title: 'Execution Support', description: 'Support during airflow visualization, pressure challenges, mapping and monitoring studies.' },
          { step: 4, icon: 'file-text', title: 'Reporting', description: 'Qualification reports, deviation summaries and recommendations for ongoing monitoring.' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you support both new facility qualification and legacy system assessment?', answer: 'Yes. We handle full DQ/IQ/OQ/PQ programs for new facilities and gap-based assessments for existing systems that need documented qualification.' },
          { question: 'How do you handle multi-zone facilities?', answer: 'We develop zone-specific protocols reflecting each area\'s classification and product exposure, while ensuring the overall pressure cascade is verified as an integrated system.' },
          { question: 'Can you support requalification after HVAC modifications?', answer: 'Yes. We define the requalification scope based on the change — from targeted parameter verification to full requalification where the change impact warrants it.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Qualify your HVAC system with confidence.',
        description: 'Our consultants can review your current qualification status and propose a practical plan.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'HVAC Validation Services | SkillBee Solution',
      metaDescription: 'HVAC qualification for pharmaceutical cleanrooms — airflow, pressure differentials, temperature, humidity and particulate monitoring per EU GMP Annex 1.',
      focusKeyword: 'HVAC validation',
      secondaryKeywords: ['cleanroom qualification', 'HVAC qualification', 'aseptic processing', 'environmental monitoring', 'EU GMP Annex 1'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'water-system-validation-pw-wfi',
    title: 'Water System Validation (PW/WFI)',
    category: 'pharmaceutical-validation',
    template: 'process',
    displayOrder: 8,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Validation of Purified Water and Water for Injection systems — generation, distribution, storage and ongoing monitoring.',
    heroDescription:
      'Water is the most widely used utility in pharmaceutical manufacturing — and one of the most heavily regulated. We support validation of Purified Water (PW) and Water for Injection (WFI) systems, covering pretreatment, generation, distribution loops, storage and ongoing monitoring programs aligned with USP, EP and FDA expectations.',
    sections: [
      {
        type: 'process',
        heading: 'Validation Lifecycle',
        subtitle: 'From design to continuous monitoring',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'System Assessment', description: 'Review of water system design, source water quality, unit operations and distribution configuration.' },
          { step: 2, icon: 'edit', title: 'Protocol Development', description: 'IQ/OQ/PQ protocols covering chemical, microbial and endotoxin parameters with justified acceptance criteria.' },
          { step: 3, icon: 'play', title: 'Execution Support', description: 'Support during sampling, analysis and investigation of any out-of-specification results.' },
          { step: 4, icon: 'refresh', title: 'Ongoing Monitoring', description: 'Trend analysis, alert/action limit strategies and periodic review recommendations.' },
        ],
      },
      {
        type: 'features',
        heading: 'Systems We Support',
        description: 'Validation programs for the full range of pharmaceutical water systems.',
        layout: 'cards',
        items: [
          { icon: 'droplet', title: 'Purified Water (PW)', description: 'Generation, distribution and storage validation for compendial PW used in non-sterile manufacturing.' },
          { icon: 'shield', title: 'Water for Injection (WFI)', description: 'WFI generation (distillation or RO+EDI+UF), hot or ambient distribution and endotoxin control.' },
          { icon: 'settings', title: 'Pretreatment Systems', description: 'Softening, carbon filtration, RO, EDI and UV systems supporting validated water generation.' },
          { icon: 'monitor', title: 'Distribution Loops', description: 'Recirculation loop validation, dead-leg assessment and point-of-use sampling strategies.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Parameters We Address',
        description: 'Typical testing and monitoring parameters for water system validation.',
        items: [
          { title: 'Conductivity and TOC' },
          { title: 'pH and appearance' },
          { title: 'Total aerobic microbial count' },
          { title: 'Endotoxin (WFI)' },
          { title: 'Heavy metals and residual sanitizers' },
          { title: 'Temperature and flow rates' },
          { title: 'Sanitization cycle effectiveness' },
          { title: 'Alert and action limit trending' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you support both distillation and membrane-based WFI systems?', answer: 'Yes. We have validated WFI systems using both distillation and modern membrane technologies (RO + EDI + UF), adapting protocols to the specific generation method.' },
          { question: 'How do you handle seasonal variations in source water?', answer: 'We design monitoring strategies that account for seasonal source water variability, including enhanced monitoring during known challenging periods.' },
          { question: 'Can you support water system revalidation after modifications?', answer: 'Yes. We assess the change impact and define the appropriate revalidation scope — from targeted parameter verification to full requalification where warranted.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Validate your water systems with confidence.',
        description: 'Our consultants can assess your current water system validation status and propose next steps.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Water System Validation PW WFI | SkillBee Solution',
      metaDescription: 'Purified Water and Water for Injection system validation — generation, distribution, storage and monitoring programs aligned with USP and FDA expectations.',
      focusKeyword: 'water system validation',
      secondaryKeywords: ['PW validation', 'WFI validation', 'purified water system', 'water for injection', 'pharmaceutical water systems'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'compressed-air-validation',
    title: 'Compressed Air Validation',
    category: 'pharmaceutical-validation',
    template: 'minimal',
    displayOrder: 9,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Pharmaceutical Validation Consulting',
    shortDescription:
      'Qualification of compressed air systems for pharmaceutical manufacturing — quality testing, distribution validation and monitoring.',
    heroDescription:
      'Compressed air comes into direct contact with product in many pharmaceutical processes — from tablet coating to aseptic filling. We support qualification of compressed air systems, covering generation equipment, distribution networks, quality testing and ongoing monitoring to ensure air quality meets pharmacopoeial and process requirements.',
    sections: [
      {
        type: 'features',
        heading: 'Compressed Air Quality Assurance',
        description: 'Validation programs that demonstrate your compressed air meets the quality your processes require.',
        layout: 'cards',
        items: [
          { icon: 'gauge', title: 'Generation System Qualification', description: 'IQ/OQ of compressors, dryers, filters and oil-free systems.' },
          { icon: 'activity', title: 'Quality Testing', description: 'Oil, moisture, particulate and microbial testing per pharmacopoeial limits.' },
          { icon: 'monitor', title: 'Distribution Validation', description: 'Point-of-use sampling, dead-leg assessment and pressure verification.' },
          { icon: 'refresh', title: 'Ongoing Monitoring', description: 'Routine testing schedules, alert limits and requalification triggers.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Testing Parameters',
        description: 'Typical parameters addressed in compressed air validation.',
        items: [
          { title: 'Oil content (including vapor phase)' },
          { title: 'Moisture / dew point' },
          { title: 'Particulate matter' },
          { title: 'Microbial contamination' },
          { title: 'Pressure and flow rates' },
          { title: 'Odor and taste (where applicable)' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'What quality standard applies to pharmaceutical compressed air?', answer: 'Compressed air used in pharmaceutical manufacturing typically must meet pharmacopoeial standards for purified air or oil-free air, depending on the application. We help you determine the appropriate standard for each use point.' },
          { question: 'Do you validate both instrument air and process air?', answer: 'Yes. We assess the quality requirements for each air type — instrument air often has different requirements than product-contact process air — and design appropriate validation strategies.' },
          { question: 'How often should compressed air be re-tested?', answer: 'Testing frequency depends on the system design, usage and risk assessment. We help you establish a risk-based monitoring schedule aligned with regulatory expectations.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Ensure your compressed air meets pharmaceutical standards.',
        description: 'Our consultants can assess your current compressed air validation status.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Compressed Air Validation Services | SkillBee Solution',
      metaDescription: 'Compressed air system qualification for pharmaceutical manufacturing — quality testing, distribution validation and monitoring programs.',
      focusKeyword: 'compressed air validation',
      secondaryKeywords: ['compressed air quality', 'oil-free air', 'pharmaceutical compressed air', 'air system qualification'],
      schemaType: 'Service',
    },
  },

  // ------------------------------------------------------------------
  // REGULATORY & COMPLIANCE
  // ------------------------------------------------------------------
  {
    slug: 'regulatory-affairs-consulting',
    title: 'Regulatory Affairs Consulting',
    category: 'regulatory-compliance',
    template: 'consulting',
    displayOrder: 10,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'Strategic regulatory affairs support — submission planning, agency interactions, compliance strategy and lifecycle management.',
    heroDescription:
      'Regulatory requirements evolve constantly, and navigating them requires both technical knowledge and strategic judgment. Our regulatory affairs consultants support pharmaceutical and life science companies with submission strategy, agency communications, compliance planning and lifecycle regulatory management across major markets.',
    sections: [
      {
        type: 'features',
        heading: 'Regulatory Support Services',
        description: 'Comprehensive regulatory affairs support for product development and lifecycle management.',
        layout: 'cards',
        items: [
          { icon: 'file-text', title: 'Submission Strategy', description: 'Regulatory pathway planning, submission sequencing and dossier structure for major markets.' },
          { icon: 'users', title: 'Agency Liaison', description: 'Preparation for and support during regulatory meetings, inspections and information requests.' },
          { icon: 'shield', title: 'Compliance Assessment', description: 'Gap analysis of existing documentation and processes against current regulatory requirements.' },
          { icon: 'trending-up', title: 'Lifecycle Management', description: 'Ongoing regulatory intelligence, change management and variation strategy.' },
        ],
      },
      {
        type: 'columns',
        heading: 'Markets We Support',
        layout: 'cards',
        items: [
          { icon: 'globe', title: 'US FDA', description: 'ANDA, NDA, BLA and supplement submissions; pre-ANDA and pre-NDA meetings.' },
          { icon: 'globe', title: 'EU EMA', description: 'MAA, variation and renewal submissions across EU member states.' },
          { icon: 'globe', title: 'Other Markets', description: 'Support for emerging markets including India, Southeast Asia and Latin America.' },
        ],
      },
      {
        type: 'process',
        heading: 'How We Work',
        subtitle: 'A structured consulting approach',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'Discovery', description: 'Understanding your product, development stage, target markets and regulatory challenges.' },
          { step: 2, icon: 'edit', title: 'Strategy Development', description: 'Regulatory pathway recommendation, submission plan and resource requirements.' },
          { step: 3, icon: 'play', title: 'Execution Support', description: 'Hands-on support for submissions, agency interactions and compliance activities.' },
          { step: 4, icon: 'refresh', title: 'Ongoing Partnership', description: 'Continuous regulatory intelligence and strategic guidance throughout the product lifecycle.' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you support both innovator and generic products?', answer: 'Yes. We support a range of product types including small molecules, biologics, medical devices and complex generics, with strategies tailored to each regulatory pathway.' },
          { question: 'Can you help with regulatory inspections and audits?', answer: 'We provide inspection readiness support, mock inspection services and response strategy for regulatory observations and warning letters.' },
          { question: 'What markets do you specialize in?', answer: 'We have particular depth in US FDA and EU EMA requirements, with working knowledge of major emerging markets including India, Brazil and Southeast Asia.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Navigate regulatory complexity with confidence.',
        description: 'Our consultants can assess your regulatory position and propose a strategic plan.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Regulatory Affairs Consulting | SkillBee Solution',
      metaDescription: 'Pharmaceutical regulatory affairs consulting — submission strategy, agency liaison, compliance assessment and lifecycle management for US FDA and EU EMA.',
      focusKeyword: 'regulatory affairs consulting',
      secondaryKeywords: ['FDA regulatory consulting', 'EMA submission support', 'pharmaceutical regulatory strategy', 'ANDA NDA consulting'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'product-registration-support',
    title: 'Product Registration Support',
    category: 'regulatory-compliance',
    template: 'consulting',
    displayOrder: 11,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'End-to-end product registration support — dossier preparation, submission management and authority correspondence.',
    heroDescription:
      'Product registration is the gateway to market access. We support pharmaceutical companies through the complete registration process — from dossier gap assessment and compilation through submission, authority queries and approval — ensuring your product reaches the market efficiently and compliantly.',
    sections: [
      {
        type: 'features',
        heading: 'Registration Services',
        description: 'Comprehensive support for product registration across target markets.',
        layout: 'cards',
        items: [
          { icon: 'file-text', title: 'Dossier Preparation', description: 'Compilation and review of CTD-format dossiers including quality, nonclinical and clinical modules.' },
          { icon: 'send', title: 'Submission Management', description: 'Electronic submission preparation, tracking and management of authority acknowledgments.' },
          { icon: 'messages', title: 'Query Response', description: 'Preparation of responses to authority information requests and deficiency letters.' },
          { icon: 'check-circle', title: 'Approval & Launch Support', description: 'Post-approval activities, label finalization and market launch coordination.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'What We Handle',
        description: 'Typical scope elements for a product registration engagement.',
        items: [
          { title: 'CTD dossier gap assessment' },
          { title: 'Module 3 (Quality) compilation' },
          { title: 'Module 2 (Summaries) preparation' },
          { title: 'Labeling and package insert review' },
          { title: 'Submission form completion' },
          { title: 'Authority correspondence management' },
          { title: 'Variation and renewal planning' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Which registration types do you support?', answer: 'We support new chemical entity (NCE) registrations, generic ANDA filings, biologics license applications, medical device registrations and combination products.' },
          { question: 'Can you work with our existing regulatory team?', answer: 'Yes. We frequently augment internal regulatory teams, providing specialized expertise for specific submissions or markets while your team retains overall control.' },
          { question: 'How do you handle authority queries?', answer: 'We prepare technically sound, well-referenced responses that address the authority\'s concerns directly while maintaining the integrity of the original submission.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Streamline your product registration process.',
        description: 'Our consultants can assess your dossier readiness and propose a registration strategy.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Product Registration Support Services | SkillBee Solution',
      metaDescription: 'End-to-end pharmaceutical product registration support — dossier preparation, submission management, authority queries and approval coordination.',
      focusKeyword: 'product registration support',
      secondaryKeywords: ['pharmaceutical registration', 'CTD dossier', 'ANDA submission', 'drug registration consulting'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'labeling-compliance',
    title: 'Labeling Compliance',
    category: 'regulatory-compliance',
    template: 'corporate',
    displayOrder: 12,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'Review and approval support for product labeling, package inserts and promotional materials across regulatory markets.',
    heroDescription:
      'Product labeling is both a regulatory requirement and a patient safety critical element. We provide expert review of labels, package inserts, carton and container labeling, and promotional materials to ensure compliance with FDA, EMA and other authority requirements — while maintaining consistency across markets.',
    sections: [
      {
        type: 'features',
        heading: 'Labeling Review Services',
        description: 'Comprehensive labeling compliance support for pharmaceutical products.',
        layout: 'cards',
        items: [
          { icon: 'file-text', title: 'Label Content Review', description: 'Review of prescribing information, package inserts and patient information leaflets against current requirements.' },
          { icon: 'monitor', title: 'Artwork Verification', description: 'Verification of artwork against approved labeling, including version control and change tracking.' },
          { icon: 'globe', title: 'Multi-Market Harmonization', description: 'Assessment of labeling consistency across markets with identification of required regional variations.' },
          { icon: 'shield', title: 'Promotional Material Review', description: 'Review of promotional and educational materials for compliance with advertising regulations.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Review Scope',
        description: 'Elements typically assessed during a labeling compliance review.',
        items: [
          { title: 'Indications and usage statements' },
          { title: 'Dosage and administration' },
          { title: 'Warnings and precautions' },
          { title: 'Adverse reactions' },
          { title: 'Drug interactions' },
          { title: 'Storage and handling' },
          { title: 'Required regulatory statements' },
          { title: 'Artwork-to-content verification' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you review both FDA and EMA labeling?', answer: 'Yes. We are experienced with US prescribing information (PI), EU SmPC and PIL requirements, as well as labeling for other major markets.' },
          { question: 'Can you support labeling changes and variations?', answer: 'Yes. We assess the regulatory impact of proposed labeling changes and support the preparation of variation submissions where required.' },
          { question: 'Do you review promotional materials?', answer: 'We provide review of promotional and educational materials for compliance with FDA OPDP and equivalent authority requirements in other markets.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Ensure your labeling meets regulatory requirements.',
        description: 'Our consultants can review your current labeling and identify compliance gaps.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Labeling Compliance Services | SkillBee Solution',
      metaDescription: 'Pharmaceutical labeling compliance review — prescribing information, package inserts, artwork verification and multi-market harmonization.',
      focusKeyword: 'labeling compliance',
      secondaryKeywords: ['prescribing information review', 'package insert compliance', 'FDA labeling', 'EMA SmPC review', 'pharmaceutical labeling'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'renewals-and-variations',
    title: 'Renewals and Variations',
    category: 'regulatory-compliance',
    template: 'minimal',
    displayOrder: 13,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'License renewal and product variation management — keeping your marketing authorizations current and compliant.',
    heroDescription:
      'Marketing authorizations require periodic renewal and ongoing management of variations throughout the product lifecycle. We support pharmaceutical companies with renewal applications, variation submissions and lifecycle regulatory maintenance to ensure uninterrupted market access.',
    sections: [
      {
        type: 'features',
        heading: 'Lifecycle Regulatory Services',
        description: 'Ongoing regulatory maintenance for approved pharmaceutical products.',
        layout: 'cards',
        items: [
          { icon: 'refresh', title: 'License Renewals', description: 'Preparation and submission of renewal applications with updated documentation and stability data.' },
          { icon: 'edit', title: 'Variations Management', description: 'Assessment, categorization and submission of Type IA, IB and II variations across markets.' },
          { icon: 'file-text', title: 'Periodic Safety Updates', description: 'PSUR/PBRER preparation support and safety signal management.' },
          { icon: 'trending-up', title: 'Lifecycle Strategy', description: 'Proactive planning for upcoming regulatory requirements and market expansions.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Services Included',
        description: 'Typical scope for renewals and variations engagements.',
        items: [
          { title: 'Renewal application preparation' },
          { title: 'Stability data compilation' },
          { title: 'Variation impact assessment' },
          { title: 'Submission documentation' },
          { title: 'Authority correspondence' },
          { title: 'Post-approval change management' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'How far in advance should renewal applications be submitted?', answer: 'Timing varies by market and product type. We help you establish a renewal calendar and ensure submissions are filed well ahead of expiration deadlines.' },
          { question: 'Do you support variations across multiple markets simultaneously?', answer: 'Yes. We can manage variation submissions across multiple markets, ensuring consistency while addressing market-specific requirements.' },
          { question: 'What types of variations do you handle?', answer: 'We handle the full range — from minor Type IA variations to major Type II changes including manufacturing site transfers, process changes and specification updates.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Keep your marketing authorizations current.',
        description: 'Our consultants can review your renewal and variation requirements.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Renewals and Variations Services | SkillBee Solution',
      metaDescription: 'Pharmaceutical license renewal and product variation management — submission preparation, authority correspondence and lifecycle regulatory maintenance.',
      focusKeyword: 'renewals and variations',
      secondaryKeywords: ['marketing authorization renewal', 'variation submission', 'Type II variation', 'PSUR preparation', 'post-approval changes'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'gmp-compliance-consulting',
    title: 'GMP Compliance Consulting',
    category: 'regulatory-compliance',
    template: 'consulting',
    displayOrder: 14,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'GMP compliance assessment and remediation — gap analysis, SOP development, training and inspection readiness for pharmaceutical manufacturers.',
    heroDescription:
      'GMP compliance is not a destination but a continuous state of control. We help pharmaceutical manufacturers assess their current compliance position, identify gaps against EU GMP, FDA cGMP and other standards, and implement practical remediation programs that satisfy both regulators and operational realities.',
    sections: [
      {
        type: 'features',
        heading: 'GMP Compliance Services',
        description: 'Practical GMP compliance support for pharmaceutical manufacturers.',
        layout: 'cards',
        items: [
          { icon: 'search', title: 'Gap Assessment', description: 'Comprehensive review of quality systems, documentation and practices against applicable GMP requirements.' },
          { icon: 'edit', title: 'Remediation Planning', description: 'Prioritized action plans with realistic timelines, resource requirements and implementation support.' },
          { icon: 'file-text', title: 'SOP Development', description: 'Development and revision of standard operating procedures aligned with current GMP expectations.' },
          { icon: 'users', title: 'Training & Competency', description: 'GMP training programs, competency assessment and ongoing education support.' },
        ],
      },
      {
        type: 'columns',
        heading: 'Standards We Work With',
        layout: 'cards',
        items: [
          { icon: 'shield', title: 'EU GMP', description: 'EudraLex Volume 4 compliance including Annex 1, 11, 15 and product-specific annexes.' },
          { icon: 'shield', title: 'FDA cGMP', description: '21 CFR Parts 210, 211 and related FDA guidance documents.' },
          { icon: 'shield', title: 'WHO GMP', description: 'WHO GMP guidelines for markets requiring WHO certification.' },
          { icon: 'shield', title: 'PIC/S', description: 'PIC/S GMP guide compliance for participating authority markets.' },
        ],
      },
      {
        type: 'process',
        heading: 'Our Approach',
        subtitle: 'Assessment to sustainable compliance',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'Current State Assessment', description: 'Review of quality manual, SOPs, batch records, validation status and facility conditions.' },
          { step: 2, icon: 'edit', title: 'Gap Analysis', description: 'Identification and prioritization of compliance gaps with risk-based remediation recommendations.' },
          { step: 3, icon: 'play', title: 'Implementation Support', description: 'Hands-on support for SOP development, process improvements and documentation remediation.' },
          { step: 4, icon: 'check-circle', title: 'Verification & Training', description: 'Effectiveness verification, staff training and ongoing compliance monitoring recommendations.' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'How long does a GMP compliance assessment take?', answer: 'A typical assessment takes 1-2 weeks on-site depending on facility size, followed by a detailed report with prioritized recommendations.' },
          { question: 'Do you support both new facility qualification and existing site remediation?', answer: 'Yes. We support new facility GMP readiness assessments as well as remediation programs for established sites facing compliance challenges.' },
          { question: 'Can you prepare us for a regulatory inspection?', answer: 'We provide inspection readiness assessments, mock inspection services and response strategy support for actual inspections.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Achieve sustainable GMP compliance.',
        description: 'Our consultants can assess your current compliance position and propose a practical remediation plan.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'GMP Compliance Consulting | SkillBee Solution',
      metaDescription: 'GMP compliance consulting for pharmaceutical manufacturers — gap assessment, remediation planning, SOP development and inspection readiness.',
      focusKeyword: 'GMP compliance consulting',
      secondaryKeywords: ['EU GMP compliance', 'FDA cGMP', 'GMP gap assessment', 'pharmaceutical compliance', 'GMP remediation'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'quality-assurance-consulting',
    title: 'Quality Assurance Consulting',
    category: 'regulatory-compliance',
    template: 'corporate',
    displayOrder: 15,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'Quality assurance system consulting — QMS development, deviation management, CAPA systems and quality metrics for regulated industries.',
    heroDescription:
      'A robust quality assurance system is the backbone of regulatory compliance and product quality. We help pharmaceutical and life science companies develop, assess and improve their quality management systems — from QMS design and SOP frameworks through deviation management, CAPA systems and quality metrics.',
    sections: [
      {
        type: 'features',
        heading: 'QA Consulting Services',
        description: 'Quality assurance support across the product lifecycle.',
        layout: 'cards',
        items: [
          { icon: 'settings', title: 'QMS Development', description: 'Design and implementation of quality management systems aligned with ICH Q10 and regulatory expectations.' },
          { icon: 'search', title: 'Deviation Management', description: 'Deviation investigation support, root cause analysis and CAPA effectiveness verification.' },
          { icon: 'trending-up', title: 'Quality Metrics', description: 'Development of quality performance indicators, trending and management review support.' },
          { icon: 'file-text', title: 'Quality Agreements', description: 'Preparation and review of quality agreements with suppliers, CMOs and partners.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Areas We Cover',
        description: 'Typical scope elements for QA consulting engagements.',
        items: [
          { title: 'Quality manual and SOP framework' },
          { title: 'Change control procedures' },
          { title: 'Deviation and OOS investigation' },
          { title: 'CAPA system design and effectiveness' },
          { title: 'Supplier quality management' },
          { title: 'Management review processes' },
          { title: 'Quality risk management (ICH Q9)' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you support both small and large pharmaceutical companies?', answer: 'Yes. We scale our approach to your organization size — from establishing a foundational QMS for a startup to optimizing complex systems for established manufacturers.' },
          { question: 'Can you help with CAPA system implementation?', answer: 'Yes. We help design CAPA systems that are practical, compliant and effective — including root cause analysis methodologies and effectiveness verification approaches.' },
          { question: 'Do you provide ongoing QA support or project-based consulting?', answer: 'We offer both. Many clients start with a specific project (e.g., QMS gap assessment) and continue with ongoing advisory support as their needs evolve.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Strengthen your quality assurance system.',
        description: 'Our consultants can assess your current QA system and propose improvements.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Quality Assurance Consulting | SkillBee Solution',
      metaDescription: 'Pharmaceutical quality assurance consulting — QMS development, deviation management, CAPA systems and quality metrics for regulated industries.',
      focusKeyword: 'quality assurance consulting',
      secondaryKeywords: ['QMS consulting', 'CAPA system', 'deviation management', 'ICH Q10', 'pharmaceutical quality systems'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'documentation-sop-management',
    title: 'Documentation and SOP Management',
    category: 'regulatory-compliance',
    template: 'minimal',
    displayOrder: 16,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Regulatory & Compliance Consulting',
    shortDescription:
      'Documentation lifecycle management — SOP development, document control systems and regulatory submission documentation.',
    heroDescription:
      'Effective documentation is the foundation of GMP compliance. We help pharmaceutical companies develop, review and manage their documentation systems — from SOP frameworks and templates through document control procedures and regulatory submission documentation.',
    sections: [
      {
        type: 'features',
        heading: 'Documentation Services',
        description: 'Comprehensive documentation support for regulated environments.',
        layout: 'cards',
        items: [
          { icon: 'file-text', title: 'SOP Development', description: 'Development of standard operating procedures that are clear, compliant and practical for daily use.' },
          { icon: 'settings', title: 'Document Control Systems', description: 'Design and implementation of document management systems with version control and access management.' },
          { icon: 'edit', title: 'Template Development', description: 'Creation of standardized templates for protocols, reports, forms and records.' },
          { icon: 'check-circle', title: 'Document Review', description: 'Review of existing documentation for compliance, clarity and consistency.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Documentation We Handle',
        description: 'Typical documentation types we develop or review.',
        items: [
          { title: 'Standard Operating Procedures (SOPs)' },
          { title: 'Validation protocols and reports' },
          { title: 'Batch manufacturing records' },
          { title: 'Quality control procedures' },
          { title: 'Training materials and records' },
          { title: 'Regulatory submission documents' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you develop SOPs from scratch or review existing ones?', answer: 'Both. We can develop new SOPs based on your processes and requirements, or review and improve existing documentation for compliance and clarity.' },
          { question: 'Can you help implement a document management system?', answer: 'Yes. We help select, configure and implement document management systems appropriate for your organization size and regulatory requirements.' },
          { question: 'Do you provide training on documentation requirements?', answer: 'We offer training sessions on GMP documentation requirements, document control procedures and best practices for regulated environments.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Get your documentation under control.',
        description: 'Our consultants can assess your current documentation system and propose improvements.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Documentation SOP Management | SkillBee Solution',
      metaDescription: 'Pharmaceutical documentation and SOP management — SOP development, document control systems, templates and regulatory submission documentation.',
      focusKeyword: 'documentation SOP management',
      secondaryKeywords: ['SOP development', 'document control', 'GMP documentation', 'pharmaceutical SOPs', 'document management system'],
      schemaType: 'Service',
    },
  },
];
