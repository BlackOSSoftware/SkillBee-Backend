import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { LiveMeetingJob } from '../models/LiveMeetingJob.js';
import { AppNotification } from '../models/AppNotification.js';
import { User } from '../models/User.js';
import { LiveAttendance } from '../models/LiveAttendance.js';
import { LiveRecording } from '../models/LiveRecording.js';

assertLocalTestingDatabase(env.MONGODB_URI);
await connectDatabase();

const course = await Course.findOne({ slug: 'skillbee-immediate-teams-live-testing', deletedAt: null }).lean();
const lesson = await CourseLesson.findOne({ courseId: course._id, type: 'live', deletedAt: null }).lean();
const live = lesson.content.liveSession;
const jobs = await LiveMeetingJob.find({ lessonId: lesson._id }).select('type status attempts scheduledFor lastError').lean();
const users = await User.find({
  email: {
    $in: [
      'local.instructor.teams@skillbee.test',
      'local.student1.teams@skillbee.test',
      'local.student2.teams@skillbee.test',
    ],
  },
}).select('_id email').lean();
const notifications = await AppNotification.find({
  recipientId: { $in: users.map((user) => user._id) },
  'data.lessonId': lesson._id.toString(),
}).select('recipientId type title eventKey createdAt').lean();
const attendance = await LiveAttendance.countDocuments({ lessonId: lesson._id });
const recordings = await LiveRecording.countDocuments({ lessonId: lesson._id });

console.log(
  JSON.stringify(
    {
      database: 'skillbee_local_testing',
      nowUtc: new Date().toISOString(),
      courseId: course._id.toString(),
      lessonId: lesson._id.toString(),
      meetingId: live.meetingId || null,
      meetingStatus: live.meetingStatus || null,
      recordingStatus: live.recordingStatus || null,
      startsAt: live.startsAt,
      endsAt: live.endsAt,
      joinUrl: live.meetingJoinUrl || null,
      hostJoinUrl: live.hostMeetingUrl || live.meetingJoinUrl || null,
      jobs: jobs.map((job) => ({
        type: job.type,
        status: job.status,
        attempts: job.attempts,
        scheduledFor: job.scheduledFor,
        lastError: job.lastError || null,
      })),
      notifications: notifications.map((item) => ({
        type: item.type,
        title: item.title,
        eventKey: item.eventKey,
      })),
      attendanceCount: attendance,
      recordingCount: recordings,
    },
    null,
    2
  )
);

await disconnectDatabase();
await disconnectRedis();
process.exit(0);
