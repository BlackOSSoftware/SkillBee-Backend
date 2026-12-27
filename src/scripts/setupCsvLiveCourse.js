/**
 * Creates the real "Computerized System Validation (CSV) – 15-Day Practical
 * Live Training" LIVE_SESSION course, its 15 scheduled live lessons, and
 * enrolls the existing student blackossoftware@gmail.com through the
 * application → approval → conversion → activation workflow.
 *
 * Uses only existing services (course/curriculum/lesson/liveApplication/
 * enrollment/users) — no direct model inserts for business records.
 *
 * Idempotent: skips course creation if the slug already exists.
 *
 * Usage: node src/scripts/setupCsvLiveCourse.js
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { COURSE_STATUS, USER_STATUS } from '../config/security.js';
import { Course } from '../models/Course.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';
import { LiveCourseApplication } from '../models/LiveCourseApplication.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import * as courseService from '../modules/courses/services/course.service.js';
import * as curriculumService from '../modules/courses/services/curriculum.service.js';
import * as lessonService from '../modules/courses/services/lesson.service.js';
import * as liveApplicationService from '../modules/liveApplications/services/liveApplication.service.js';
import * as enrollmentService from '../modules/enrollment/services/enrollment.service.js';
import { updateUserStatus } from '../services/users.service.js';
import { uploadImageBufferToCloudinary, isCloudinaryConfigured } from '../modules/media/services/cloudinary.service.js';

const STUDENT_EMAIL = 'blackossoftware@gmail.com';
const CATEGORY_ID = '6ae8630c78b730a6748a151c'; // CSV / CSA (Demo)
const INSTRUCTOR_ID = '6ae84b396724f5e59e796fa2'; // Rahul Iyer (instructor role)

const COURSE = {
  title: 'Computerized System Validation (CSV) – 15-Day Practical Live Training',
  shortDescription:
    'A 15-day live, instructor-led Computerized System Validation program covering GAMP 5, validation lifecycle, IQ/OQ/PQ, risk assessment, test documentation, deviations, CAPA and final assessment — for pharma & life-science professionals.',
  description: `
<h2>About this program</h2>
<p>Computerized System Validation (CSV) is a regulatory-critical skill for pharmaceutical, biotechnology and medical-device organizations. This 15-day live training takes you from regulatory foundations to a practical, audit-ready validation project — delivered entirely through live online classes with an experienced instructor.</p>
<h2>What you will learn</h2>
<ul>
<li>Global regulatory expectations for computerized systems (FDA, EMA, WHO, ICH)</li>
<li>GAMP 5 categories, lifecycle approach and risk-based validation</li>
<li>Writing URS, FS, DS and validation plans that auditors accept</li>
<li>Designing and executing IQ, OQ and PQ protocols with real examples</li>
<li>Risk assessment (FMEA), traceability matrices and test documentation</li>
<li>Deviation, CAPA and change-control management in a validation context</li>
<li>Preparing for a final practical assessment and project discussion</li>
</ul>
<h2>Who should attend</h2>
<p>QA, QC, validation, IT and project professionals in pharma, biotech, medical devices and CROs who need practical CSV skills — or teams onboarding staff into validation roles.</p>
<h2>Program format</h2>
<p>15 consecutive days of live online classes (90 minutes each, 7:00–8:30 PM IST). Every session includes lecture, worked examples and Q&amp;A. Recordings of completed sessions are made available to enrolled students.</p>`,
  learningObjectives: [
    { title: 'Regulatory foundations', description: 'Understand FDA 21 CFR Part 11, EU Annex 11, GAMP 5 and ICH expectations for computerized systems.' },
    { title: 'Validation lifecycle mastery', description: 'Plan and execute the full validation lifecycle from URS through PQ and periodic review.' },
    { title: 'Risk-based approach', description: 'Apply FMEA-style risk assessment to right-size validation effort.' },
    { title: 'Practical documentation', description: 'Draft URS, FS/DS, validation plans, protocols and traceability matrices.' },
    { title: 'IQ/OQ/PQ execution', description: 'Design and run qualification protocols with real-world examples.' },
    { title: 'Deviation & CAPA handling', description: 'Manage deviations, CAPA and change control within validation projects.' },
    { title: 'Assessment readiness', description: 'Complete a practical validation project and defend it in the final assessment.' },
  ],
  requirements: [
    'Basic understanding of pharmaceutical manufacturing or quality systems',
    'Familiarity with computers and digital systems used in regulated environments',
    'No prior CSV certification required — beginners welcome with QA/validation background',
    'A laptop with internet for live classes and document exercises',
  ],
  targetAudience: [
    'QA / QC professionals in pharma & biotech',
    'Validation engineers and specialists',
    'IT / system owners in regulated organizations',
    'Project managers implementing computerized systems',
    'Professionals preparing for CSV certification',
  ],
  faqs: [
    {
      question: 'Is this course live or self-paced?',
      answer: 'Fully live. You attend 15 consecutive days of instructor-led online classes. Recordings of completed sessions are shared with enrolled students.',
    },
    {
      question: 'What is the class timing?',
      answer: 'Daily 7:00 PM – 8:30 PM IST for 15 consecutive days. Join links are shared before each class.',
    },
    {
      question: 'Will I receive a certificate?',
      answer: 'Yes — a completion certificate is issued after the final practical assessment and project discussion.',
    },
    {
      question: 'Do I need prior CSV experience?',
      answer: 'No. The program starts from regulatory fundamentals and builds to practical project work. Basic QA or pharma manufacturing exposure helps.',
    },
  ],
  tags: ['csv', 'gamp5', 'validation', 'pharma', 'live', 'iq-oq-pq', 'annex11'],
  level: 'intermediate',
  language: 'en',
  courseType: 'LIVE_SESSION',
  durationValue: 15,
  durationUnit: 'days',
  pricing: {
    type: 'paid',
    regularPrice: 25000,
    salePrice: 18000,
    currency: 'INR',
    taxConfiguration: { taxEnabled: false, taxPercent: 0, taxClass: '', taxInclusive: true },
  },
  liveSession: {
    batchName: 'CSV Live Batch — December 2026',
    startDate: '2026-12-21T00:00:00.000Z',
    endDate: '2027-01-04T00:00:00.000Z',
    sessionMode: 'Live Online',
    sessionSchedule: 'Daily 7:00–8:30 PM IST for 15 consecutive days',
  },
  enrollment: { limitEnabled: true, maximumStudents: 30 },
  certificate: { enabled: true, minimumCompletionPercentage: 80, autoIssue: false },
  seo: {
    metaTitle: 'Computerized System Validation (CSV) – 15-Day Live Training | SkillBee',
    metaDescription:
      '15-day live Computerized System Validation training: GAMP 5, IQ/OQ/PQ, risk assessment, test documentation, deviations & CAPA. Pharma & life-science professionals.',
  },
};

const TOPICS = [
  { title: 'Week 1 — Foundations & Validation Planning', days: [1, 2, 3, 4, 5] },
  { title: 'Week 2 — Risk, Specifications & Qualification', days: [6, 7, 8, 9, 10] },
  { title: 'Week 3 — Testing, Documentation, CAPA & Assessment', days: [11, 12, 13, 14, 15] },
];

const LESSONS = [
  { day: 1, title: 'Introduction to CSV', agenda: 'What CSV is, why it matters, GxP overview, computerized system landscape, validation vs verification.' },
  { day: 2, title: 'Regulatory Requirements', agenda: 'FDA 21 CFR Part 11, EU Annex 11, WHO TRS, ICH Q9 — what auditors expect from computerized systems.' },
  { day: 3, title: 'GAMP 5 Fundamentals', agenda: 'GAMP 5 categories 1–5, lifecycle approach, supplier assessment, configuration vs customization.' },
  { day: 4, title: 'Validation Lifecycle', agenda: 'End-to-end lifecycle: concept, project, qualification, operation, retirement — and where CSV fits.' },
  { day: 5, title: 'User Requirements Specification', agenda: 'Writing a URS that is testable, traceable and audit-ready — with a worked example.' },
  { day: 6, title: 'Functional and Design Specifications', agenda: 'FS/DS structure, traceability to URS, design review, interface and security requirements.' },
  { day: 7, title: 'Risk Assessment', agenda: 'FMEA for computerized systems, severity/occurrence/detectability scoring, risk control measures.' },
  { day: 8, title: 'Validation Planning', agenda: 'Validation plan/master plan structure, roles & responsibilities, acceptance criteria, scheduling.' },
  { day: 9, title: 'Installation Qualification', agenda: 'IQ protocol design, installation checks, environment verification, IQ execution and reporting.' },
  { day: 10, title: 'Operational Qualification', agenda: 'OQ protocol design, functional testing, boundary conditions, OQ execution and evidence capture.' },
  { day: 11, title: 'Performance Qualification', agenda: 'PQ in real-world conditions, process validation linkage, PQ protocol and report writing.' },
  { day: 12, title: 'Test Documentation', agenda: 'Test scripts, traceability matrix, test evidence, logbooks, and documentation best practices.' },
  { day: 13, title: 'Deviation and CAPA Management', agenda: 'Deviation classification, investigation, root cause, CAPA planning and effectiveness checks.' },
  { day: 14, title: 'Validation Documentation and Review', agenda: 'Validation summary report, periodic review, change control, audit readiness checklist.' },
  { day: 15, title: 'Final Practical Assessment and Project Discussion', agenda: 'Practical validation project presentation, Q&A, feedback and certification criteria.' },
];

const THUMBNAIL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="0.55" stop-color="#1e293b"/>
      <stop offset="1" stop-color="#0b1220"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#22d3ee"/>
      <stop offset="1" stop-color="#34d399"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <circle cx="1120" cy="120" r="260" fill="#22d3ee" opacity="0.08"/>
  <circle cx="120" cy="640" r="220" fill="#34d399" opacity="0.07"/>
  <rect x="80" y="120" width="8" height="480" rx="4" fill="url(#accent)"/>
  <text x="140" y="200" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#f8fafc">SkillBee</text>
  <text x="140" y="330" font-family="Segoe UI, Arial, sans-serif" font-size="64" font-weight="800" fill="#f8fafc">Computerized System</text>
  <text x="140" y="410" font-family="Segoe UI, Arial, sans-serif" font-size="64" font-weight="800" fill="url(#accent)">Validation (CSV)</text>
  <rect x="140" y="460" width="360" height="56" rx="28" fill="#22d3ee" opacity="0.14"/>
  <text x="320" y="497" font-family="Segoe UI, Arial, sans-serif" font-size="26" font-weight="600" fill="#67e8f9" text-anchor="middle">15-Day Practical Live Training</text>
  <text x="140" y="580" font-family="Segoe UI, Arial, sans-serif" font-size="28" fill="#94a3b8">GAMP 5  •  IQ / OQ / PQ  •  Risk Assessment  •  CAPA</text>
  <text x="140" y="630" font-family="Segoe UI, Arial, sans-serif" font-size="24" fill="#64748b">Live online classes  •  7:00–8:30 PM IST  •  Pharma &amp; Life Sciences</text>
</svg>`;

/** 19:00–20:30 Asia/Kolkata on a given UTC date → UTC ISO instants (IST = UTC+5:30, no DST). */
function istClassWindow(dateUtc) {
  const y = dateUtc.getUTCFullYear();
  const m = dateUtc.getUTCMonth();
  const d = dateUtc.getUTCDate();
  // 19:00 IST = 13:30 UTC ; 20:30 IST = 15:00 UTC
  const startsAt = new Date(Date.UTC(y, m, d, 13, 30, 0));
  const endsAt = new Date(Date.UTC(y, m, d, 15, 0, 0));
  return { startsAt, endsAt };
}

async function main() {
  await connectDatabase();

  // ---- Admin context (super admin) ----
  const adminRole = await Role.findOne({ slug: 'super_admin', isActive: true }).lean();
  if (!adminRole) throw new Error('super_admin role not found');
  const adminUser = await User.findOne({ roleId: adminRole._id, status: USER_STATUS.ACTIVE, deletedAt: null }).lean();
  if (!adminUser) throw new Error('No active super admin user found');
  const adminReq = { user: adminUser, role: { ...adminRole, slug: 'super_admin' }, permissions: [] };
  console.log(`Admin context: ${adminUser.email}`);

  // ---- Idempotency ----
  const existing = await Course.findOne({ slug: /computerized-system-validation-csv-15-day/i, deletedAt: null }).lean();
  if (existing) {
    console.log(`Course already exists: ${existing._id} (${existing.slug}) — skipping creation.`);
    await disconnectDatabase();
    return;
  }

  // ---- Thumbnail (real upload to Cloudinary via existing service) ----
  let thumbnail = null;
  if (isCloudinaryConfigured()) {
    try {
      thumbnail = await uploadImageBufferToCloudinary(Buffer.from(THUMBNAIL_SVG, 'utf8'), {
        folder: 'skillbee/course_thumbnail',
        publicId: 'csv-15-day-live-training',
        originalFileName: 'csv-15-day-live-training.svg',
      });
      console.log(`Thumbnail uploaded: ${thumbnail.secureUrl}`);
    } catch (err) {
      console.warn(`Thumbnail upload failed (${err.message}) — course will be created without thumbnail and publish will fail until one is added.`);
    }
  } else {
    console.warn('Cloudinary not configured — thumbnail skipped.');
  }

  // ---- Course ----
  const courseInput = { ...COURSE, categoryIds: [CATEGORY_ID], instructorIds: [INSTRUCTOR_ID] };
  if (thumbnail) courseInput.thumbnail = thumbnail;
  const created = await courseService.createCourse(adminReq, courseInput);
  const courseId = created.id;
  console.log(`Course created: ${courseId} (${created.slug})`);

  // ---- Topics + 15 live lessons ----
  const topicIds = {};
  for (const t of TOPICS) {
    const topic = await curriculumService.createTopic(adminReq, courseId, {
      title: t.title,
      status: 'published',
      availabilityType: 'immediate',
    });
    topicIds[t.title] = topic.id;
    console.log(`Topic created: ${topic.id} — ${t.title}`);
  }

  // Schedule: 15 consecutive days starting Monday 2026-12-21, 7:00–8:30 PM IST daily.
  const startDay = new Date(Date.UTC(2026, 11, 21)); // 2026-12-21
  const lessonIds = [];
  for (const lesson of LESSONS) {
    const dayDate = new Date(startDay.getTime() + (lesson.day - 1) * 24 * 60 * 60 * 1000);
    const { startsAt, endsAt } = istClassWindow(dayDate);
    const topicTitle = TOPICS.find((t) => t.days.includes(lesson.day)).title;
    const createdLesson = await lessonService.createLesson(adminReq, topicIds[topicTitle], {
      title: `Day ${String(lesson.day).padStart(2, '0')} — ${lesson.title}`,
      type: 'live',
      description: `<p>${lesson.agenda}</p>`,
      sortOrder: lesson.day - 1,
      liveSession: {
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        timezone: 'Asia/Kolkata',
        dayNumber: lesson.day,
        durationMinutes: 90,
        joinWindowMinutes: 30,
        instructorId: INSTRUCTOR_ID,
        instructions: `Live class agenda: ${lesson.agenda}. Join link is shared before class start. Recording available after class.`,
      },
    });
    const lessonId = createdLesson.lesson.id;
    await lessonService.changeLessonStatus(adminReq, lessonId, 'published');
    lessonIds.push(lessonId);
    console.log(`  Day ${String(lesson.day).padStart(2, '0')}: ${startsAt.toISOString()} → ${endsAt.toISOString()} (${lesson.title})`);
  }
  console.log(`Created ${lessonIds.length} published live lessons.`);

  // ---- Publish course ----
  const published = await courseService.changeCourseStatus(adminReq, courseId, COURSE_STATUS.PUBLISHED);
  console.log(`Course published: ${published.status}`);

  // ---- Student: verify, activate, apply, approve, convert, activate enrollment ----
  const student = await User.findOne({ email: STUDENT_EMAIL, deletedAt: null }).lean();
  if (!student) {
    console.log(`\nSTOP: student ${STUDENT_EMAIL} not found — enrollment skipped.`);
    await disconnectDatabase();
    return;
  }
  console.log(`\nStudent found: ${student.firstName} ${student.lastName} (${student._id}) status=${student.status}`);

  if (student.status !== USER_STATUS.ACTIVE) {
    await updateUserStatus(student._id.toString(), USER_STATUS.ACTIVE);
    console.log('Student account activated via updateUserStatus.');
  }

  const studentRole = await Role.findById(student.roleId).lean();
  const studentReq = { user: student, role: studentRole, permissions: [] };

  // Application (idempotent — skip if one already exists for this course)
  let application = await LiveCourseApplication.findOne({
    email: STUDENT_EMAIL,
    liveCourse: courseId,
    deletedAt: null,
  }).lean();

  if (!application) {
    const app = await liveApplicationService.submitApplication(studentReq, {
      name: `${student.firstName} ${student.lastName}`.trim(),
      email: STUDENT_EMAIL,
      whatsappNumber: '+917566793018',
      currentCompany: '',
      currentCity: 'India',
      courseInterested: 'Computerized System Validation Course',
      liveCourse: courseId,
      applicationType: 'LIVE_SESSION',
      referralSource: 'Website',
      comment: 'Enrolled via SkillBee admin setup for CSV 15-day live batch.',
    });
    application = app;
    console.log(`Application submitted: ${app.applicationReference} (${app.status})`);
  } else {
    console.log(`Application already exists: ${application.applicationReference} (${application.status})`);
  }

  const appId = application.id || application._id?.toString();
  const freshApp = await LiveCourseApplication.findById(appId).lean();

  if (freshApp.status !== 'CONVERTED') {
    if (!['APPROVED'].includes(freshApp.status)) {
      await liveApplicationService.updateApplicationStatus(adminReq, appId, 'APPROVED');
      console.log('Application approved.');
    }
    const result = await liveApplicationService.convertApplication(adminReq, appId);
    console.log(`Application converted → enrollment ${result.application.convertedEnrollment} (${result.alreadyConverted ? 'already' : 'new'})`);
  } else {
    console.log('Application already CONVERTED.');
  }

  // Activate the pending enrollment through the existing admin workflow.
  const enrollment = await CourseEnrollment.findOne({
    courseId,
    studentId: student._id,
    deletedAt: null,
  }).lean();
  if (enrollment) {
    if (enrollment.status !== 'active') {
      await enrollmentService.updateEnrollmentStatus(
        adminReq,
        enrollment._id.toString(),
        'active',
        'Live course admission confirmed by admin'
      );
      console.log(`Enrollment activated: ${enrollment._id} (was ${enrollment.status})`);
    } else {
      console.log(`Enrollment already active: ${enrollment._id}`);
    }
  } else {
    console.log('WARNING: no enrollment found after conversion.');
  }

  // ---- Verification summary ----
  const lessonCount = await (await import('../models/CourseLesson.js')).CourseLesson.countDocuments({
    courseId,
    deletedAt: null,
    status: 'published',
  });
  const finalCourse = await Course.findById(courseId).lean();
  console.log('\n===== SUMMARY =====');
  console.log(`Course: ${finalCourse.title}`);
  console.log(`Course ID: ${courseId}`);
  console.log(`Slug: ${finalCourse.slug}`);
  console.log(`Status: ${finalCourse.status} | Type: ${finalCourse.effectiveCourseType?.() ?? finalCourse.courseType}`);
  console.log(`Published lessons: ${lessonCount}`);
  console.log(`Thumbnail: ${finalCourse.thumbnail?.secureUrl ?? 'MISSING'}`);
  console.log(`Student: ${STUDENT_EMAIL} — enrollment ${enrollment ? enrollment.status : 'NONE'}`);
  console.log('Teams: meetings auto-create once TEAMS_* env vars are configured and TEAMS_ENABLED=true.');

  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error('SETUP FAILED:', err);
  try {
    await disconnectDatabase();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
