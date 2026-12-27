/**
 * Create one temporary immediate live course for local Teams testing.
 * Does not modify the existing 15-day local testing course.
 *
 * Usage: npm run setup:immediate-local-teams
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { COURSE_STATUS, ROLE_SLUGS } from '../config/security.js';
import { Course } from '../models/Course.js';
import { CourseCategory } from '../models/CourseCategory.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { CourseTopic } from '../models/CourseTopic.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import * as courseService from '../modules/courses/services/course.service.js';
import * as curriculumService from '../modules/courses/services/curriculum.service.js';
import * as lessonService from '../modules/courses/services/lesson.service.js';
import * as enrollmentService from '../modules/enrollment/services/enrollment.service.js';

const COURSE_SLUG = 'skillbee-immediate-teams-live-testing';
const COURSE_TITLE = 'SkillBee – Immediate Microsoft Teams Live Testing';
const EXISTING_COURSE_SLUG = 'csv-local-teams-testing-batch';
const CATEGORY_SLUG = 'local-teams-testing';

const EMAILS = {
  admin: 'local.admin.teams@skillbee.test',
  instructor: 'local.instructor.teams@skillbee.test',
  student1: 'local.student1.teams@skillbee.test',
  student2: 'local.student2.teams@skillbee.test',
};

const THUMBNAIL = {
  provider: 'cloudinary',
  publicId: 'skillbee/local-testing/immediate-teams-live',
  secureUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
  width: 1280,
  height: 720,
  format: 'jpg',
  bytes: 120000,
};

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing setup: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

function istLabel(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function actorReq(user, role) {
  return { user, role, permissions: role.permissions || [] };
}

async function requireUser(email, roleSlug) {
  const user = await User.findOne({ email, deletedAt: null }).populate('roleId');
  if (!user) throw new Error(`Required synthetic account missing: ${email}`);
  if (user.roleId?.slug !== roleSlug) {
    throw new Error(`Account ${email} has unexpected role ${user.roleId?.slug}`);
  }
  return user;
}

async function ensureEnrollment(adminReq, student, course) {
  const existing = await CourseEnrollment.findOne({
    courseId: course._id,
    studentId: student._id,
    deletedAt: null,
  });
  if (existing?.status === 'active') return existing;
  if (existing) {
    await enrollmentService.updateEnrollmentStatus(
      adminReq,
      existing._id.toString(),
      'active',
      'Immediate local Teams testing enrollment activation'
    );
    return CourseEnrollment.findById(existing._id);
  }
  const created = await enrollmentService.createManualEnrollment(adminReq, {
    studentId: student._id.toString(),
    courseId: course._id.toString(),
    enrollmentType: 'admin_granted',
    status: 'active',
    reason: 'Immediate local Teams testing enrollment',
  });
  return CourseEnrollment.findById(created.id);
}

async function main() {
  assertIsolatedLocalTesting();
  await connectDatabase();
  assertIsolatedLocalTesting();

  const existingBatch = await Course.findOne({ slug: EXISTING_COURSE_SLUG, deletedAt: null }).lean();
  const admin = await requireUser(EMAILS.admin, ROLE_SLUGS.SUPER_ADMIN);
  const instructor = await requireUser(EMAILS.instructor, ROLE_SLUGS.INSTRUCTOR);
  const student1 = await requireUser(EMAILS.student1, ROLE_SLUGS.STUDENT);
  const student2 = await requireUser(EMAILS.student2, ROLE_SLUGS.STUDENT);
  const adminRole = await Role.findById(admin.roleId._id || admin.roleId);
  const adminReq = actorReq(admin, adminRole);

  const category = await CourseCategory.findOne({ slug: CATEGORY_SLUG, deletedAt: null });
  if (!category) throw new Error('Local testing category is missing. Run the local seed first.');

  const now = new Date();
  const startsAt = new Date(now.getTime() + 10 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);

  let course = await Course.findOne({ slug: COURSE_SLUG, deletedAt: null });
  if (!course) {
    const created = await courseService.createCourse(adminReq, {
      title: COURSE_TITLE,
      slug: COURSE_SLUG,
      shortDescription: 'Temporary local course for one immediate Microsoft Teams live-class test.',
      description:
        '<p>Temporary local testing course. One live lesson starts about 10 minutes after creation. Not a commercial batch.</p>',
      thumbnail: THUMBNAIL,
      categoryIds: [category._id.toString()],
      instructorIds: [instructor._id.toString()],
      level: 'all_levels',
      language: 'en',
      courseType: 'LIVE_SESSION',
      durationValue: 30,
      durationUnit: 'minutes',
      pricing: { type: 'paid', regularPrice: 1, salePrice: null, currency: 'INR' },
      liveSession: {
        batchName: 'Immediate Teams Testing Batch',
        startDate: startsAt,
        endDate: endsAt,
        sessionMode: 'Live Online',
        sessionSchedule: 'Immediate 30-minute live class, Asia/Kolkata',
      },
      enrollment: { limitEnabled: true, maximumStudents: 5 },
      seo: { metaTitle: COURSE_TITLE, metaDescription: 'Temporary immediate Teams test.', noIndex: true },
      tags: ['local-testing', 'immediate', 'teams'],
    });
    course = await Course.findById(created.id);
  }

  let topic = await CourseTopic.findOne({
    courseId: course._id,
    title: 'Immediate Live Class',
    deletedAt: null,
  });
  if (!topic) {
    const createdTopic = await curriculumService.createTopic(adminReq, course._id.toString(), {
      title: 'Immediate Live Class',
      status: 'published',
      availabilityType: 'immediate',
    });
    topic = await CourseTopic.findById(createdTopic.id);
  }

  let lesson = await CourseLesson.findOne({
    courseId: course._id,
    type: 'live',
    deletedAt: null,
  });
  if (!lesson) {
    const createdLesson = await lessonService.createLesson(adminReq, topic._id.toString(), {
      title: 'Immediate Microsoft Teams Live Class',
      type: 'live',
      description: '<p>Temporary immediate live class for local Teams end-to-end testing.</p>',
      liveSession: {
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        timezone: 'Asia/Kolkata',
        dayNumber: 1,
        durationMinutes: 30,
        joinWindowMinutes: 30,
        instructorId: instructor._id.toString(),
        instructions: 'Join this temporary local Teams test class from SkillBee.',
      },
    });
    lesson = await CourseLesson.findById(createdLesson.lesson.id);
  }

  if (lesson.status !== 'published') {
    await lessonService.changeLessonStatus(adminReq, lesson._id.toString(), 'published');
    lesson = await CourseLesson.findById(lesson._id);
  }

  if (course.status !== COURSE_STATUS.PUBLISHED) {
    await courseService.changeCourseStatus(adminReq, course._id.toString(), COURSE_STATUS.PUBLISHED);
    course = await Course.findById(course._id);
  }

  const enrollment1 = await ensureEnrollment(adminReq, student1, course);
  const enrollment2 = await ensureEnrollment(adminReq, student2, course);

  const live = lesson.content.liveSession;
  const existingDay1 = existingBatch
    ? await CourseLesson.findOne({
        courseId: existingBatch._id,
        'content.liveSession.dayNumber': 1,
        deletedAt: null,
      }).lean()
    : null;

  console.log(
    JSON.stringify(
      {
        database: 'skillbee_local_testing',
        serverNowUtc: now.toISOString(),
        serverNowIst: istLabel(now),
        courseId: course._id.toString(),
        courseStatus: course.status,
        courseType: course.courseType,
        batchName: course.liveSession?.batchName || null,
        lessonId: lesson._id.toString(),
        lessonStatus: lesson.status,
        startsAtUtc: new Date(live.startsAt).toISOString(),
        endsAtUtc: new Date(live.endsAt).toISOString(),
        startsAtIst: istLabel(new Date(live.startsAt)),
        endsAtIst: istLabel(new Date(live.endsAt)),
        timezone: live.timezone,
        durationMinutes: live.durationMinutes,
        instructorId: instructor._id.toString(),
        enrollments: [
          { student: 'student1', status: enrollment1.status },
          { student: 'student2', status: enrollment2.status },
        ],
        existingFifteenDayCourseUntouched: Boolean(existingBatch),
        existingDay1MeetingPresent: Boolean(
          existingDay1?.content?.liveSession?.meetingId || existingDay1?.content?.liveSession?.teamsEventId
        ),
        autoRecordingEnabled: Boolean(env.TEAMS_AUTO_RECORDING_ENABLED),
        recordingSyncEnabled: Boolean(env.TEAMS_RECORDING_SYNC_ENABLED),
        recordingStorageProvider: env.TEAMS_RECORDING_STORAGE_PROVIDER || 'local',
      },
      null,
      2
    )
  );

  await new Promise((resolve) => setTimeout(resolve, 400));
  await disconnectDatabase();
  await disconnectRedis();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('IMMEDIATE COURSE SETUP FAILED:', err.message);
  try {
    await disconnectDatabase();
    await disconnectRedis();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
