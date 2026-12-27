import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { User } from '../models/User.js';

assertLocalTestingDatabase(env.MONGODB_URI);
await connectDatabase();

const course = await Course.findOne({ slug: 'skillbee-immediate-teams-live-testing', deletedAt: null }).lean();
const lesson = await CourseLesson.findOne({ courseId: course._id, type: 'live', deletedAt: null }).lean();
const enrollments = await CourseEnrollment.find({ courseId: course._id, deletedAt: null }).lean();
const users = await User.find({
  email: {
    $in: [
      'local.instructor.teams@skillbee.test',
      'local.student1.teams@skillbee.test',
      'local.student2.teams@skillbee.test',
      'local.unenrolled.teams@skillbee.test',
    ],
  },
}).select('email firstName lastName').lean();

const byId = Object.fromEntries(users.map((user) => [String(user._id), user.email]));

console.log(
  JSON.stringify(
    {
      courseId: String(course._id),
      courseSlug: course.slug,
      lessonId: String(lesson._id),
      joinUrl: lesson.content.liveSession.meetingJoinUrl,
      enrollments: enrollments.map((row) => ({
        email: byId[String(row.studentId)] || String(row.studentId),
        status: row.status,
      })),
      users: users.map((user) => ({ email: user.email, name: `${user.firstName} ${user.lastName}` })),
    },
    null,
    2
  )
);

await disconnectDatabase();
await disconnectRedis();
process.exit(0);
