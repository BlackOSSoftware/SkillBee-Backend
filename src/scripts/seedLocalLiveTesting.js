/**
 * Idempotent synthetic seed for isolated local live-class / Teams testing.
 *
 * Always run through:
 *   npm run seed:local-live-testing
 *
 * Connects only when SKILLBEE_LOCAL_TESTING=true and the database is
 * 127.0.0.1/skillbee_local_testing. Uses existing services and validations.
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { COURSE_STATUS, ROLE_SLUGS, USER_STATUS } from '../config/security.js';
import { Course } from '../models/Course.js';
import { CourseCategory } from '../models/CourseCategory.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { CourseTopic } from '../models/CourseTopic.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { createUserSchema } from '../validators/user.validators.js';
import { createUser } from '../services/users.service.js';
import * as categoryService from '../modules/courses/services/category.service.js';
import * as courseService from '../modules/courses/services/course.service.js';
import * as curriculumService from '../modules/courses/services/curriculum.service.js';
import * as lessonService from '../modules/courses/services/lesson.service.js';
import * as enrollmentService from '../modules/enrollment/services/enrollment.service.js';

const COURSE_SLUG = 'csv-local-teams-testing-batch';
const COURSE_TITLE = 'Computerized System Validation – Local Teams Testing Batch';
const CATEGORY_SLUG = 'local-teams-testing';
const LOCAL_PASSWORD = 'SkillBeeLocal#2026';

const ACCOUNTS = {
  admin: {
    firstName: 'Local',
    lastName: 'Admin',
    email: 'local.admin.teams@skillbee.test',
    phone: '+919000000010',
    roleSlug: ROLE_SLUGS.SUPER_ADMIN,
  },
  instructor: {
    firstName: 'Local',
    lastName: 'Instructor',
    email: 'local.instructor.teams@skillbee.test',
    phone: '+919000000011',
    roleSlug: ROLE_SLUGS.INSTRUCTOR,
  },
  student1: {
    firstName: 'Local',
    lastName: 'StudentOne',
    email: 'local.student1.teams@skillbee.test',
    phone: '+919000000012',
    roleSlug: ROLE_SLUGS.STUDENT,
  },
  student2: {
    firstName: 'Local',
    lastName: 'StudentTwo',
    email: 'local.student2.teams@skillbee.test',
    phone: '+919000000013',
    roleSlug: ROLE_SLUGS.STUDENT,
  },
  unenrolled: {
    firstName: 'Local',
    lastName: 'Unenrolled',
    email: 'local.unenrolled.teams@skillbee.test',
    phone: '+919000000014',
    roleSlug: ROLE_SLUGS.STUDENT,
  },
};

const TOPICS = [
  { title: 'Week 1 — Foundations & Validation Planning', days: [1, 2, 3, 4, 5] },
  { title: 'Week 2 — Risk, Specifications & Qualification', days: [6, 7, 8, 9, 10] },
  { title: 'Week 3 — Testing, Documentation, CAPA & Assessment', days: [11, 12, 13, 14, 15] },
];

const LESSONS = [
  { day: 1, title: 'Introduction to CSV', agenda: 'What CSV is, why it matters, GxP overview, computerized system landscape.' },
  { day: 2, title: 'Regulatory Requirements', agenda: 'FDA 21 CFR Part 11, EU Annex 11, WHO TRS, ICH Q9 expectations.' },
  { day: 3, title: 'GAMP 5 Fundamentals', agenda: 'GAMP 5 categories, lifecycle approach, supplier assessment.' },
  { day: 4, title: 'Validation Lifecycle', agenda: 'Concept through retirement and where CSV fits.' },
  { day: 5, title: 'User Requirements Specification', agenda: 'Writing a testable, traceable, audit-ready URS.' },
  { day: 6, title: 'Functional and Design Specifications', agenda: 'FS/DS structure, traceability, design review.' },
  { day: 7, title: 'Risk Assessment', agenda: 'FMEA scoring and risk control measures for computerized systems.' },
  { day: 8, title: 'Validation Planning', agenda: 'Validation plan structure, roles, acceptance criteria, scheduling.' },
  { day: 9, title: 'Installation Qualification', agenda: 'IQ protocol design, execution, and reporting.' },
  { day: 10, title: 'Operational Qualification', agenda: 'OQ protocol design, functional testing, evidence capture.' },
  { day: 11, title: 'Performance Qualification', agenda: 'PQ in real-world conditions and report writing.' },
  { day: 12, title: 'Test Documentation', agenda: 'Test scripts, traceability matrix, and evidence.' },
  { day: 13, title: 'Deviation and CAPA Management', agenda: 'Deviation classification, investigation, CAPA planning.' },
  { day: 14, title: 'Validation Documentation and Review', agenda: 'Summary report, periodic review, audit readiness.' },
  { day: 15, title: 'Final Practical Assessment', agenda: 'Practical project presentation, Q&A, and certification criteria.' },
];

const THUMBNAIL = {
  provider: 'cloudinary',
  publicId: 'skillbee/local-testing/csv-local-teams-batch',
  secureUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
  width: 1280,
  height: 720,
  format: 'jpg',
  bytes: 120000,
};

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing to seed: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

function istYmd(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addIstDays(ymd, days) {
  const noon = new Date(`${ymd}T12:00:00+05:30`);
  return istYmd(new Date(noon.getTime() + days * 24 * 60 * 60 * 1000));
}

function classWindow(ymd) {
  return {
    startsAt: new Date(`${ymd}T19:00:00+05:30`),
    endsAt: new Date(`${ymd}T20:30:00+05:30`),
  };
}

function batchDates() {
  const firstDay = addIstDays(istYmd(new Date()), 1);
  const lastDay = addIstDays(firstDay, 14);
  return { firstDay, lastDay };
}

function actorReq(user, role) {
  return {
    user,
    role,
    permissions: role.permissions || [],
  };
}

async function ensureAccount(spec) {
  const role = await Role.findBySlug(spec.roleSlug);
  if (!role) throw new Error(`Role missing: ${spec.roleSlug}`);

  const existing = await User.findOne({ email: spec.email, deletedAt: null }).populate('roleId');
  if (existing) {
    if (existing.roleId?.slug !== spec.roleSlug) {
      throw new Error(`Existing ${spec.email} has unexpected role ${existing.roleId?.slug}`);
    }
    return existing;
  }

  const payload = createUserSchema.parse({
    firstName: spec.firstName,
    lastName: spec.lastName,
    email: spec.email,
    phone: spec.phone,
    password: LOCAL_PASSWORD,
    roleId: role._id.toString(),
    status: USER_STATUS.ACTIVE,
    emailVerified: true,
    phoneVerified: true,
  });
  const created = await createUser(payload);
  return User.findById(created.id).populate('roleId');
}

async function ensureCategory(adminUser) {
  const existing = await CourseCategory.findOne({ slug: CATEGORY_SLUG, deletedAt: null });
  if (existing) return existing;
  const created = await categoryService.createCategory(adminUser._id, {
    name: 'Local Teams Testing',
    slug: CATEGORY_SLUG,
    description: 'Synthetic category for isolated local live-class testing.',
    status: 'active',
  });
  return CourseCategory.findById(created.id);
}

async function ensureCourse(adminReq, category, instructor, dates) {
  const existing = await Course.findOne({ slug: COURSE_SLUG, deletedAt: null });
  if (existing) return existing;

  const created = await courseService.createCourse(adminReq, {
    title: COURSE_TITLE,
    slug: COURSE_SLUG,
    shortDescription:
      'Synthetic 15-day live CSV batch for isolated local Microsoft Teams testing. Not a commercial course.',
    description:
      '<p>Synthetic local testing batch. Daily live classes run 7:00 PM–8:30 PM Asia/Kolkata. Do not treat this as production training data.</p>',
    thumbnail: THUMBNAIL,
    categoryIds: [category._id.toString()],
    instructorIds: [instructor._id.toString()],
    level: 'intermediate',
    language: 'en',
    courseType: 'LIVE_SESSION',
    durationValue: 15,
    durationUnit: 'days',
    pricing: {
      type: 'paid',
      regularPrice: 1,
      salePrice: null,
      currency: 'INR',
    },
    liveSession: {
      batchName: 'Local Teams Testing Batch',
      startDate: new Date(`${dates.firstDay}T00:00:00+05:30`),
      endDate: new Date(`${dates.lastDay}T23:59:59+05:30`),
      sessionMode: 'Live Online',
      sessionSchedule: 'Daily classes at 7:00 PM–8:30 PM Asia/Kolkata',
    },
    enrollment: { limitEnabled: true, maximumStudents: 10 },
    seo: {
      metaTitle: COURSE_TITLE,
      metaDescription: 'Synthetic local Teams testing batch.',
      noIndex: true,
    },
    tags: ['local-testing', 'csv', 'teams'],
  });
  return Course.findById(created.id);
}

async function ensureTopics(adminReq, courseId) {
  const topicIds = {};
  for (const topic of TOPICS) {
    let existing = await CourseTopic.findOne({
      courseId,
      title: topic.title,
      deletedAt: null,
    });
    if (!existing) {
      const created = await curriculumService.createTopic(adminReq, courseId, {
        title: topic.title,
        status: 'published',
        availabilityType: 'immediate',
      });
      existing = await CourseTopic.findById(created.id);
    } else if (existing.status !== 'published') {
      await curriculumService.changeTopicStatus(adminReq, existing._id.toString(), 'published');
      existing = await CourseTopic.findById(existing._id);
    }
    topicIds[topic.title] = existing._id.toString();
  }
  return topicIds;
}

async function ensureLessons(adminReq, course, instructor, topicIds, dates) {
  const lessonIds = [];
  for (const lesson of LESSONS) {
    const ymd = addIstDays(dates.firstDay, lesson.day - 1);
    const { startsAt, endsAt } = classWindow(ymd);
    const title = `Day ${String(lesson.day).padStart(2, '0')} — ${lesson.title}`;
    let existing = await CourseLesson.findOne({
      courseId: course._id,
      'content.liveSession.dayNumber': lesson.day,
      deletedAt: null,
    });

    if (!existing) {
      const topicTitle = TOPICS.find((topic) => topic.days.includes(lesson.day)).title;
      const created = await lessonService.createLesson(adminReq, topicIds[topicTitle], {
        title,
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
          instructorId: instructor._id.toString(),
          instructions: `Local testing agenda: ${lesson.agenda}`,
        },
      });
      existing = await CourseLesson.findById(created.lesson.id);
    }

    if (existing.status !== 'published') {
      await lessonService.changeLessonStatus(adminReq, existing._id.toString(), 'published');
    }
    lessonIds.push(existing._id.toString());
  }
  return lessonIds;
}

async function ensureEnrollment(adminReq, student, course) {
  const existing = await CourseEnrollment.findOne({
    courseId: course._id,
    studentId: student._id,
    deletedAt: null,
  });
  if (existing && existing.status === 'active') return existing;

  if (existing) {
    await enrollmentService.updateEnrollmentStatus(
      adminReq,
      existing._id.toString(),
      'active',
      'Local testing enrollment activation'
    );
    return CourseEnrollment.findById(existing._id);
  }

  const created = await enrollmentService.createManualEnrollment(adminReq, {
    studentId: student._id.toString(),
    courseId: course._id.toString(),
    enrollmentType: 'admin_granted',
    status: 'active',
    reason: 'Synthetic local Teams testing enrollment',
  });
  return CourseEnrollment.findById(created.id || created._id);
}

async function main() {
  assertIsolatedLocalTesting();
  await connectDatabase();
  assertIsolatedLocalTesting();

  const dates = batchDates();
  const admin = await ensureAccount(ACCOUNTS.admin);
  const instructor = await ensureAccount(ACCOUNTS.instructor);
  const student1 = await ensureAccount(ACCOUNTS.student1);
  const student2 = await ensureAccount(ACCOUNTS.student2);
  const unenrolled = await ensureAccount(ACCOUNTS.unenrolled);

  const adminRole = await Role.findById(admin.roleId._id || admin.roleId);
  const adminReq = actorReq(admin, adminRole);

  const category = await ensureCategory(admin);
  const course = await ensureCourse(adminReq, category, instructor, dates);
  const topicIds = await ensureTopics(adminReq, course._id.toString());
  const lessonIds = await ensureLessons(adminReq, course, instructor, topicIds, dates);

  const freshCourse = await Course.findById(course._id);
  if (freshCourse.status !== COURSE_STATUS.PUBLISHED) {
    await courseService.changeCourseStatus(adminReq, course._id.toString(), COURSE_STATUS.PUBLISHED);
  }

  const enrollment1 = await ensureEnrollment(adminReq, student1, course);
  const enrollment2 = await ensureEnrollment(adminReq, student2, course);

  const publishedLessons = await CourseLesson.countDocuments({
    courseId: course._id,
    deletedAt: null,
    status: 'published',
    type: 'live',
  });

  console.log(
    JSON.stringify(
      {
        database: 'skillbee_local_testing',
        courseId: course._id.toString(),
        slug: COURSE_SLUG,
        title: COURSE_TITLE,
        batchStartIst: dates.firstDay,
        batchEndIst: dates.lastDay,
        publishedLessons,
        lessonCount: lessonIds.length,
        instructorId: instructor._id.toString(),
        student1Id: student1._id.toString(),
        student2Id: student2._id.toString(),
        unenrolledStudentId: unenrolled._id.toString(),
        enrollments: [
          { id: enrollment1._id.toString(), status: enrollment1.status },
          { id: enrollment2._id.toString(), status: enrollment2.status },
        ],
      },
      null,
      2
    )
  );

  await new Promise((resolve) => setTimeout(resolve, 500));
  await disconnectDatabase();
  await disconnectRedis();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('LOCAL SEED FAILED:', err.message);
  try {
    await disconnectDatabase();
    await disconnectRedis();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
