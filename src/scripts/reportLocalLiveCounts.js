import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { LiveMeetingJob } from '../models/LiveMeetingJob.js';
import { AppNotification } from '../models/AppNotification.js';
import { Course } from '../models/Course.js';

assertLocalTestingDatabase(env.MONGODB_URI);
await connectDatabase();

const course = await Course.findOne({ slug: 'csv-local-teams-testing-batch', deletedAt: null }).lean();
const meetings = await CourseLesson.countDocuments({
  courseId: course._id,
  deletedAt: null,
  $or: [
    { 'content.liveSession.meetingId': { $nin: [null, ''] } },
    { 'content.liveSession.teamsEventId': { $nin: [null, ''] } },
  ],
});
const jobStatuses = await LiveMeetingJob.aggregate([
  { $match: { courseId: course._id } },
  { $group: { _id: '$status', n: { $sum: 1 } } },
]);
const createJob = await LiveMeetingJob.findOne({
  courseId: course._id,
  type: 'create_meeting',
}).sort({ scheduledFor: 1 }).lean();
const liveNotifications = await AppNotification.countDocuments({ type: /^live_/ });
const lesson = await CourseLesson.findOne({
  courseId: course._id,
  'content.liveSession.dayNumber': 1,
}).lean();

console.log(
  JSON.stringify(
    {
      database: 'skillbee_local_testing',
      meetings,
      jobStatuses,
      firstCreateJob: createJob
        ? { status: createJob.status, scheduledFor: createJob.scheduledFor, attempts: createJob.attempts }
        : null,
      liveNotifications,
      day1: {
        status: lesson.content.liveSession.meetingStatus,
        recordingStatus: lesson.content.liveSession.recordingStatus,
        startsAt: lesson.content.liveSession.startsAt,
        endsAt: lesson.content.liveSession.endsAt,
        timezone: lesson.content.liveSession.timezone,
      },
    },
    null,
    2
  )
);

await disconnectDatabase();
await disconnectRedis();
process.exit(0);
