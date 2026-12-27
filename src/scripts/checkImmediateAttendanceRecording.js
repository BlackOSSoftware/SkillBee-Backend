import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { Course } from '../models/Course.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { LiveAttendance } from '../models/LiveAttendance.js';
import { LiveRecording } from '../models/LiveRecording.js';
import { LiveMeetingJob } from '../models/LiveMeetingJob.js';
import { User } from '../models/User.js';

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing check: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

async function graphToken() {
  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(env.TEAMS_TENANT_ID)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.TEAMS_CLIENT_ID,
        client_secret: env.TEAMS_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials',
      }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error('Graph token request failed');
  return body.access_token;
}

async function graphGet(token, path) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

function ist(date) {
  if (!date) return null;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(date));
}

assertIsolatedLocalTesting();
await connectDatabase();
assertIsolatedLocalTesting();

const course = await Course.findOne({ slug: 'skillbee-immediate-teams-live-testing', deletedAt: null }).lean();
const lesson = await CourseLesson.findOne({ courseId: course._id, type: 'live', deletedAt: null }).lean();
const live = lesson.content.liveSession;
const attendance = await LiveAttendance.find({ lessonId: lesson._id }).sort({ joinTime: 1 }).lean();
const recordings = await LiveRecording.find({ lessonId: lesson._id }).lean();
const jobs = await LiveMeetingJob.find({ lessonId: lesson._id }).select('type status scheduledFor lastError attempts').lean();
const enrollments = await CourseEnrollment.find({
  courseId: course._id,
  deletedAt: null,
  status: { $in: ['active', 'completed'] },
}).lean();
const students = await User.find({ _id: { $in: enrollments.map((row) => row.studentId) } })
  .select('email firstName lastName')
  .lean();

const attendedStudentIds = new Set(
  attendance.filter((row) => row.studentId).map((row) => String(row.studentId))
);

const token = await graphToken();
const organizerId = live.teamsOrganizerId || env.TEAMS_ORGANIZER_USER_ID;
const reportsRes = await graphGet(
  token,
  `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(live.meetingId)}/attendanceReports`
);
const recordingsRes = await graphGet(
  token,
  `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(live.meetingId)}/recordings`
);

const graphAttendance = [];
for (const report of reportsRes.body?.value || []) {
  const detail = await graphGet(
    token,
    `/users/${encodeURIComponent(organizerId)}/onlineMeetings/${encodeURIComponent(live.meetingId)}/attendanceReports/${encodeURIComponent(report.id)}?$expand=attendanceRecords`
  );
  for (const record of detail.body?.attendanceRecords || []) {
    graphAttendance.push({
      name: record.identity?.displayName || null,
      email: record.emailAddress || record.identity?.user?.email || null,
      role: record.role || null,
      durationSeconds: record.totalAttendanceInSeconds ?? null,
      intervals: (record.attendanceIntervals || []).map((interval) => ({
        joinIst: ist(interval.joinDateTime),
        leaveIst: ist(interval.leaveDateTime),
        durationSeconds: interval.durationInSeconds ?? null,
      })),
    });
  }
}

console.log(
  JSON.stringify(
    {
      nowIst: ist(new Date()),
      meetingStatus: live.meetingStatus,
      recordingStatus: live.recordingStatus,
      meetingEndedAt: live.meetingEndedAt || null,
      jobs: jobs.map((job) => ({
        type: job.type,
        status: job.status,
        scheduledForIst: ist(job.scheduledFor),
        attempts: job.attempts,
        lastError: job.lastError || null,
      })),
      localAttendance: attendance.map((row) => ({
        name: row.participantName,
        email: row.participantEmail || null,
        studentId: row.studentId ? String(row.studentId) : null,
        matchedStudent: Boolean(row.studentId),
        joinIst: ist(row.joinTime),
        leaveIst: ist(row.leaveTime),
        durationSeconds: row.durationSeconds,
        status: row.status,
      })),
      enrolledStudents: students.map((student) => ({
        email: student.email,
        name: `${student.firstName} ${student.lastName}`,
        attended: attendedStudentIds.has(String(student._id)),
      })),
      localRecordings: recordings.map((row) => ({
        status: row.status,
        uploadStatus: row.uploadStatus,
        sizeBytes: row.totalSizeBytes || 0,
        storageProvider: row.storageProvider || null,
        hasStorageKey: Boolean(row.storageKey),
      })),
      graph: {
        attendanceReportStatus: reportsRes.status,
        attendanceReportCount: (reportsRes.body?.value || []).length,
        attendanceError: reportsRes.status === 200 ? null : reportsRes.body?.error?.message || null,
        participants: graphAttendance,
        recordingStatus: recordingsRes.status,
        recordingCount: (recordingsRes.body?.value || []).length,
        recordingError: recordingsRes.status === 200 ? null : recordingsRes.body?.error?.message || null,
        recordings: (recordingsRes.body?.value || []).map((item) => ({
          createdIst: ist(item.createdDateTime),
          endIst: ist(item.endDateTime),
          hasContent: Boolean(item.recordingContentUrl || item.id),
        })),
      },
    },
    null,
    2
  )
);

await disconnectDatabase();
await disconnectRedis();
process.exit(0);
