/**
 * Service catalog seed data — part 2.
 * Clinical & Technical Services.
 */

export const CATALOG_PART2 = [
  {
    slug: 'clinical-trial-application-support',
    title: 'Clinical Trial Application Support',
    category: 'clinical-technical-services',
    template: 'consulting',
    displayOrder: 17,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Clinical & Technical Services',
    shortDescription:
      'Regulatory support for clinical trial applications — CTA/IND preparation, protocol amendments and safety reporting.',
    heroDescription:
      'Initiating a clinical trial requires precise regulatory documentation and timely authority interactions. We support sponsors and CROs with Clinical Trial Application (CTA), IND and equivalent submissions — covering dossier preparation, protocol amendments, safety reporting and ongoing regulatory correspondence.',
    sections: [
      {
        type: 'features',
        heading: 'Clinical Regulatory Support',
        description: 'Comprehensive support for clinical trial regulatory requirements.',
        layout: 'cards',
        items: [
          { icon: 'file-text', title: 'Application Preparation', description: 'Compilation and review of CTA/IND documentation including Investigator\'s Brochure, protocol and pharmacy manuals.' },
          { icon: 'edit', title: 'Protocol Amendments', description: 'Preparation and submission of protocol amendments with impact assessment and notification requirements.' },
          { icon: 'shield', title: 'Safety Reporting', description: 'SUSAR/SUSAR-equivalent reporting, expedited safety reports and periodic safety update support.' },
          { icon: 'users', title: 'Site & Ethics Support', description: 'Site feasibility documentation, ethics committee submissions and regulatory correspondence.' },
        ],
      },
      {
        type: 'process',
        heading: 'Our Approach',
        subtitle: 'From preparation to approval',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'Readiness Assessment', description: 'Review of existing documentation, identify gaps and define the submission strategy.' },
          { step: 2, icon: 'edit', title: 'Document Preparation', description: 'Compilation of required documents with quality review and gap closure.' },
          { step: 3, icon: 'send', title: 'Submission & Tracking', description: 'Electronic submission, authority acknowledgment tracking and query management.' },
          { step: 4, icon: 'refresh', title: 'Ongoing Support', description: 'Amendments, safety reporting and continuing regulatory obligations throughout the trial.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Documents We Handle',
        description: 'Typical documentation scope for clinical trial applications.',
        items: [
          { title: 'Clinical trial protocol' },
          { title: 'Investigator\'s Brochure' },
          { title: 'Pharmacy manual' },
          { title: 'Informed consent forms' },
          { title: 'Investigator qualifications' },
          { title: 'Safety reporting procedures' },
          { title: 'Statistical analysis plan' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Which authorities do you support for clinical trial applications?', answer: 'We support submissions to FDA (IND), EMA (CTA), CDSCO (India) and other major regulatory authorities, with experience in multi-region trial applications.' },
          { question: 'Do you support both sponsor-initiated and CRO-managed trials?', answer: 'Yes. We work with pharmaceutical sponsors, biotech companies and CROs, providing regulatory support tailored to your organizational structure.' },
          { question: 'Can you help with ongoing trial regulatory obligations?', answer: 'Yes. We provide continuing support for protocol amendments, safety reporting, annual reports and other regulatory submissions throughout the trial lifecycle.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Streamline your clinical trial regulatory process.',
        description: 'Our consultants can assess your application readiness and propose a submission strategy.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Clinical Trial Application Support | SkillBee Solution',
      metaDescription: 'Clinical trial regulatory support — CTA/IND preparation, protocol amendments, safety reporting and authority correspondence for FDA, EMA and other markets.',
      focusKeyword: 'clinical trial application support',
      secondaryKeywords: ['CTA submission', 'IND application', 'clinical trial regulatory', 'protocol amendment', 'safety reporting'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'validation-documentation',
    title: 'Validation Documentation',
    category: 'clinical-technical-services',
    template: 'corporate',
    displayOrder: 18,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Clinical & Technical Services',
    shortDescription:
      'Complete validation documentation services — protocols, reports, summaries and regulatory-ready documentation packages.',
    heroDescription:
      'Validation documentation is what regulators review to determine whether your processes, systems and methods are properly controlled. We provide comprehensive documentation services — from protocol templates and execution records through final reports and summary documentation — ensuring your validation package is complete, consistent and audit-ready.',
    sections: [
      {
        type: 'features',
        heading: 'Documentation Services',
        description: 'End-to-end validation documentation support for regulated environments.',
        layout: 'cards',
        items: [
          { icon: 'file-text', title: 'Protocol Development', description: 'Validation protocols with clear objectives, acceptance criteria and execution instructions.' },
          { icon: 'edit', title: 'Report Compilation', description: 'Validation reports summarizing results, deviations and conclusions in regulatory-ready format.' },
          { icon: 'monitor', title: 'Summary Documentation', description: 'Validation summary reports, traceability matrices and cross-reference documentation.' },
          { icon: 'check-circle', title: 'Document Review', description: 'Review of existing validation documentation for completeness, consistency and compliance.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Documentation Types',
        description: 'Typical validation documents we develop or review.',
        items: [
          { title: 'Validation master plans' },
          { title: 'IQ/OQ/PQ protocols and reports' },
          { title: 'Method validation protocols' },
          { title: 'Cleaning validation reports' },
          { title: 'CSV validation packages' },
          { title: 'Validation summary reports' },
          { title: 'Traceability matrices' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you write validation documents from scratch or review existing ones?', answer: 'Both. We can develop complete validation documentation packages or review and improve existing documentation for regulatory readiness.' },
          { question: 'Can you ensure consistency across multiple validation documents?', answer: 'Yes. We establish documentation standards and templates to ensure consistency across protocols, reports and related validation documents.' },
          { question: 'Do you support electronic documentation systems?', answer: 'We are experienced with both paper-based and electronic documentation systems, including EDMS and validation lifecycle management tools.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Get your validation documentation audit-ready.',
        description: 'Our consultants can assess your current documentation and propose improvements.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Validation Documentation Services | SkillBee Solution',
      metaDescription: 'Pharmaceutical validation documentation — protocols, reports, summary documentation and regulatory-ready validation packages.',
      focusKeyword: 'validation documentation',
      secondaryKeywords: ['validation protocol', 'validation report', 'GMP documentation', 'validation summary', 'audit-ready documentation'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'data-integrity-consulting',
    title: 'Data Integrity Consulting',
    category: 'clinical-technical-services',
    template: 'healthcare',
    displayOrder: 19,
    isFeatured: true,
    showInNavbar: true,
    heroSubtitle: 'Clinical & Technical Services',
    shortDescription:
      'Data integrity assessment and remediation — ALCOA+ compliance, audit trail review and computerized system data integrity.',
    heroDescription:
      'Data integrity is a regulatory expectation that applies to every piece of GxP data your organization generates. We help pharmaceutical companies assess their data integrity position, identify vulnerabilities and implement practical controls — covering ALCOA+ principles, audit trails, access controls and computerized system data integrity.',
    sections: [
      {
        type: 'text-image',
        heading: 'Trustworthy Data Starts with Strong Controls',
        subtitle: 'ALCOA+ compliance',
        description:
          'Regulators expect data to be Attributable, Legible, Contemporaneous, Original and Accurate — plus Complete, Consistent, Enduring and Available. We help you demonstrate that your data meets these expectations through systematic assessment and practical remediation.',
        imagePosition: 'right',
      },
      {
        type: 'features',
        heading: 'Data Integrity Services',
        description: 'Comprehensive data integrity support for regulated environments.',
        layout: 'cards',
        items: [
          { icon: 'search', title: 'Data Integrity Assessment', description: 'Review of data flows, systems, procedures and practices against ALCOA+ and regulatory expectations.' },
          { icon: 'monitor', title: 'Audit Trail Review', description: 'Assessment of audit trail configuration, review procedures and investigation of audit trail exceptions.' },
          { icon: 'shield', title: 'Access Control Review', description: 'Evaluation of user access, role definitions and privilege management for GxP systems.' },
          { icon: 'edit', title: 'Remediation Planning', description: 'Prioritized action plans for addressing data integrity gaps with practical implementation support.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Areas We Assess',
        description: 'Typical scope for a data integrity assessment.',
        items: [
          { title: 'ALCOA+ compliance across data lifecycle' },
          { title: 'Audit trail configuration and review' },
          { title: 'User access and privilege management' },
          { title: 'Backup and archival procedures' },
          { title: 'Data transcription and manual entry' },
          { title: 'Shared accounts and password practices' },
          { title: 'Metadata and timestamp integrity' },
          { title: 'Data retention and retrieval' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'What is ALCOA+ and why does it matter?', answer: 'ALCOA+ is the framework regulators use to evaluate data integrity — data must be Attributable, Legible, Contemporaneous, Original and Accurate, plus Complete, Consistent, Enduring and Available. We help you demonstrate compliance with these principles.' },
          { question: 'Do you assess both computerized and paper-based systems?', answer: 'Yes. While computerized systems receive the most attention, we also assess paper-based records, manual transcription processes and hybrid systems for data integrity vulnerabilities.' },
          { question: 'Can you help prepare for a data integrity inspection?', answer: 'We provide data integrity assessment, mock inspection services and response strategy for regulatory observations related to data integrity.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Ensure your data integrity meets regulatory expectations.',
        description: 'Our consultants can assess your current data integrity position and propose remediation steps.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Data Integrity Consulting | SkillBee Solution',
      metaDescription: 'Pharmaceutical data integrity consulting — ALCOA+ compliance, audit trail review, access controls and computerized system data integrity assessment.',
      focusKeyword: 'data integrity consulting',
      secondaryKeywords: ['ALCOA+', 'audit trail review', 'data integrity assessment', 'GxP data integrity', 'FDA data integrity'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'laboratory-system-validation',
    title: 'Laboratory System Validation',
    category: 'clinical-technical-services',
    template: 'process',
    displayOrder: 20,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Clinical & Technical Services',
    shortDescription:
      'Validation of laboratory information systems, instruments and workflows — ensuring reliable, compliant laboratory operations.',
    heroDescription:
      'Laboratory systems generate the data that supports every regulatory decision. We validate laboratory information management systems (LIMS), chromatography data systems (CDS), electronic laboratory notebooks (ELN) and laboratory instruments — ensuring they are fit for purpose, compliant with regulatory requirements and capable of producing reliable data.',
    sections: [
      {
        type: 'process',
        heading: 'Validation Approach',
        subtitle: 'Risk-based and GAMP-aligned',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'System Assessment', description: 'Evaluation of system functionality, data flows, interfaces and regulatory impact to define validation scope.' },
          { step: 2, icon: 'edit', title: 'URDS & Risk Assessment', description: 'User requirements, functional risk assessment and GAMP 5 categorization for validation strategy.' },
          { step: 3, icon: 'play', title: 'IQ/OQ/PQ Execution', description: 'Installation, operational and performance qualification with documented evidence.' },
          { step: 4, icon: 'file-text', title: 'Reporting & Release', description: 'Validation reports, traceability matrices and system release recommendations.' },
        ],
      },
      {
        type: 'services-grid',
        heading: 'Systems We Validate',
        description: 'Laboratory systems and instruments requiring validation.',
        layout: 'grid',
        items: [
          { icon: 'database', title: 'LIMS', description: 'Laboratory Information Management Systems — sample tracking, data management and reporting.', link: '/services/lims-cds-validation', linkText: 'LIMS & CDS validation' },
          { icon: 'activity', title: 'CDS', description: 'Chromatography Data Systems — integration, processing and data integrity.', link: '/services/lims-cds-validation', linkText: 'Learn more' },
          { icon: 'monitor', title: 'ELN', description: 'Electronic Laboratory Notebooks — data capture, calculations and audit trails.' },
          { icon: 'settings', title: 'Instruments', description: 'HPLC, GC, dissolution testers and other analytical instruments requiring qualification.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Validation Deliverables',
        description: 'Typical outputs of a laboratory system validation engagement.',
        items: [
          { title: 'User requirements specification' },
          { title: 'Functional risk assessment' },
          { title: 'IQ/OQ/PQ protocols and reports' },
          { title: 'Traceability matrix' },
          { title: 'Data integrity assessment' },
          { title: 'Validation summary report' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Do you follow GAMP 5 methodology?', answer: 'Yes. We apply GAMP 5 principles with a risk-based approach, categorizing systems appropriately and focusing validation effort on critical functions and data integrity.' },
          { question: 'Can you validate legacy laboratory systems?', answer: 'Yes. We assess legacy systems and develop pragmatic validation strategies — including retrospective validation or documented risk acceptance where appropriate.' },
          { question: 'Do you support instrument qualification as part of system validation?', answer: 'Yes. We integrate instrument IQ/OQ/PQ into the overall laboratory system validation strategy, ensuring instruments are qualified before system validation.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Validate your laboratory systems with confidence.',
        description: 'Our consultants can assess your laboratory systems and propose a validation strategy.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Laboratory System Validation | SkillBee Solution',
      metaDescription: 'Laboratory system validation — LIMS, CDS, ELN and instrument qualification with GAMP 5 risk-based approach and complete documentation.',
      focusKeyword: 'laboratory system validation',
      secondaryKeywords: ['LIMS validation', 'CDS validation', 'GAMP 5', 'laboratory instrument qualification', 'ELN validation'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'lims-cds-validation',
    title: 'LIMS/CDS Validation',
    category: 'clinical-technical-services',
    template: 'healthcare',
    displayOrder: 21,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Clinical & Technical Services',
    shortDescription:
      'Specialized validation for Laboratory Information Management Systems and Chromatography Data Systems — data integrity and regulatory compliance.',
    heroDescription:
      'LIMS and CDS systems are the backbone of modern QC laboratories — managing samples, data and results that support regulatory decisions. We provide specialized validation services for these critical systems, with deep focus on data integrity, audit trails, interface management and regulatory compliance.',
    sections: [
      {
        type: 'text-image',
        heading: 'Data Integrity Starts with System Validation',
        subtitle: 'LIMS & CDS specialists',
        description:
          'LIMS and CDS systems handle your most critical laboratory data. Proper validation ensures these systems are configured correctly, maintain data integrity and produce results you can defend to regulators. We bring specialized expertise in both system types and their integration with laboratory instruments.',
        imagePosition: 'right',
      },
      {
        type: 'icon-grid',
        heading: 'Systems We Specialize In',
        layout: 'grid',
        items: [
          { icon: 'database', title: 'LIMS Platforms', description: 'Sample management, workflow, reporting and integration validation for major LIMS platforms.' },
          { icon: 'activity', title: 'CDS Systems', description: 'Chromatography data processing, integration, audit trails and 21 CFR Part 11 compliance.' },
          { icon: 'share', title: 'System Interfaces', description: 'Validation of instrument-to-LIMS and LIMS-to-ERP interfaces and data transfers.' },
          { icon: 'monitor', title: 'Reporting Tools', description: 'Certificate of Analysis generation, result reporting and data export validation.' },
        ],
      },
      {
        type: 'features',
        heading: 'Validation Services',
        description: 'Specialized services for LIMS and CDS validation.',
        layout: 'cards',
        items: [
          { icon: 'search', title: 'Data Integrity Assessment', description: 'Review of system configuration, audit trails, access controls and data flows for ALCOA+ compliance.' },
          { icon: 'edit', title: 'Configuration Review', description: 'Assessment of system configuration against user requirements and regulatory expectations.' },
          { icon: 'shield', title: 'Part 11 Compliance', description: 'Evaluation of electronic signature, audit trail and access control compliance with 21 CFR Part 11.' },
          { icon: 'refresh', title: 'Upgrade & Migration', description: 'Validation support for system upgrades, migrations and interface changes.' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'Which LIMS and CDS platforms do you have experience with?', answer: 'We have validated systems from major vendors including LabWare, STARLIMS, Thermo SampleManager, Empower, Chromeleon and OpenLab CDS — with transferable methodology across platforms.' },
          { question: 'Do you validate instrument integrations?', answer: 'Yes. We validate the interfaces between instruments and LIMS/CDS systems, including data transfer accuracy, error handling and audit trail continuity.' },
          { question: 'Can you help with legacy system validation?', answer: 'Yes. We assess legacy LIMS/CDS systems and develop pragmatic validation strategies, including risk-based approaches for older platforms.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Validate your LIMS and CDS with confidence.',
        description: 'Our specialists can assess your laboratory systems and propose a validation strategy.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'LIMS CDS Validation Services | SkillBee Solution',
      metaDescription: 'Specialized validation for LIMS and CDS systems — data integrity, 21 CFR Part 11 compliance, interface validation and regulatory readiness.',
      focusKeyword: 'LIMS CDS validation',
      secondaryKeywords: ['LIMS validation', 'CDS validation', '21 CFR Part 11', 'laboratory data integrity', 'chromatography data system'],
      schemaType: 'Service',
    },
  },

  {
    slug: 'audit-inspection-readiness',
    title: 'Audit and Inspection Readiness',
    category: 'clinical-technical-services',
    template: 'consulting',
    displayOrder: 22,
    isFeatured: false,
    showInNavbar: false,
    heroSubtitle: 'Clinical & Technical Services',
    shortDescription:
      'Preparation for regulatory audits and inspections — mock audits, gap assessment and response strategy.',
    heroDescription:
      'Regulatory audits and inspections are inevitable — preparation determines the outcome. We help pharmaceutical companies prepare for FDA, EMA and other authority inspections through mock audits, gap assessments, documentation review and response strategy — turning inspection readiness from anxiety into confidence.',
    sections: [
      {
        type: 'features',
        heading: 'Readiness Services',
        description: 'Comprehensive preparation for regulatory audits and inspections.',
        layout: 'cards',
        items: [
          { icon: 'search', title: 'Mock Audits', description: 'Simulated regulatory inspections with experienced auditors, detailed findings and remediation recommendations.' },
          { icon: 'file-text', title: 'Gap Assessment', description: 'Proactive review of documentation, processes and practices to identify inspection risks before authorities do.' },
          { icon: 'users', title: 'Staff Preparation', description: 'Interview coaching, presentation skills and inspection behavior training for key personnel.' },
          { icon: 'shield', title: 'Response Strategy', description: 'Support for responding to inspection observations, Form 483s and warning letters.' },
        ],
      },
      {
        type: 'process',
        heading: 'Preparation Approach',
        subtitle: 'Structured and realistic',
        layout: 'timeline',
        items: [
          { step: 1, icon: 'search', title: 'Risk Assessment', description: 'Identification of high-risk areas based on product type, history and regulatory focus.' },
          { step: 2, icon: 'edit', title: 'Mock Inspection', description: 'Full or targeted mock audit simulating real inspection conditions and questioning.' },
          { step: 3, icon: 'file-text', title: 'Findings Report', description: 'Detailed report with observations, risk ratings and prioritized remediation recommendations.' },
          { step: 4, icon: 'check-circle', title: 'Remediation Support', description: 'Implementation support for addressing findings and verifying effectiveness.' },
        ],
      },
      {
        type: 'checklist',
        heading: 'Areas We Cover',
        description: 'Typical scope for audit and inspection readiness engagements.',
        items: [
          { title: 'Quality system documentation' },
          { title: 'Batch records and manufacturing' },
          { title: 'Laboratory controls and testing' },
          { title: 'Validation status' },
          { title: 'Data integrity practices' },
          { title: 'Complaint and deviation handling' },
          { title: 'Supplier and contractor controls' },
        ],
      },
      {
        type: 'faq',
        heading: 'Frequently Asked Questions',
        faqs: [
          { question: 'How realistic are your mock audits?', answer: 'Our mock audits are conducted by experienced former FDA/EMA inspectors who replicate real inspection conditions — including document requests, facility walkthroughs and employee interviews.' },
          { question: 'Can you prepare us for a specific upcoming inspection?', answer: 'Yes. We develop targeted preparation plans based on the inspection type, product category and historical inspection patterns for your facility type.' },
          { question: 'Do you support response to actual inspection observations?', answer: 'Yes. We help draft responses to Form 483 observations, warning letters and other regulatory communications with technically sound, well-referenced replies.' },
        ],
      },
      {
        type: 'cta',
        heading: 'Face your next inspection with confidence.',
        description: 'Our consultants can assess your readiness and propose a preparation plan.',
        cta: { text: 'Request a Consultation', url: '/contact', style: 'primary' },
      },
    ],
    seo: {
      metaTitle: 'Audit and Inspection Readiness | SkillBee Solution',
      metaDescription: 'Pharmaceutical audit and inspection readiness — mock audits, gap assessment, staff preparation and response strategy for FDA and EMA inspections.',
      focusKeyword: 'audit inspection readiness',
      secondaryKeywords: ['mock audit', 'FDA inspection preparation', 'GMP inspection', 'regulatory audit', 'inspection readiness'],
      schemaType: 'Service',
    },
  },
];
