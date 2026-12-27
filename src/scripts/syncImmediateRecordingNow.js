import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { LiveRecording } from '../models/LiveRecording.js';
import { syncRecordingForLesson } from '../modules/liveMeetings/services/recording.service.js';

if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
  throw new Error('Refusing recording sync: SKILLBEE_LOCAL_TESTING is not true.');
}
assertLocalTestingDatabase(env.MONGODB_URI);
await connectDatabase();
assertLocalTestingDatabase(env.MONGODB_URI);

const course = await Course.findOne({ slug: 'skillbee-immediate-teams-live-testing', deletedAt: null });
const lesson = await CourseLesson.findOne({ courseId: course._id, type: 'live', deletedAt: null });
const result = await syncRecordingForLesson(lesson);
const freshLesson = await CourseLesson.findById(lesson._id).lean();
const recordings = await LiveRecording.find({ lessonId: lesson._id }).lean();

console.log(
  JSON.stringify(
    {
      result,
      lessonRecordingStatus: freshLesson.content.liveSession.recordingStatus,
      recordings: recordings.map((row) => ({
        id: String(row._id),
        status: row.status,
        uploadStatus: row.uploadStatus,
        storageProvider: row.storageProvider || null,
        sizeBytes: row.totalSizeBytes || 0,
        mimeType: row.mimeType || null,
        hasStorageKey: Boolean(row.storageKey),
        lastError: row.lastError || null,
      })),
    },
    null,
    2
  )
);

await disconnectDatabase();
await disconnectRedis();
process.exit(0);
