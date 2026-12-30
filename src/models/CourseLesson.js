import mongoose from 'mongoose';
import { LESSON_TYPES, VIDEO_PROCESSING_STATUS } from '../config/security.js';

const videoSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ['uploaded', 'external'], default: 'uploaded' },
    provider: {
      type: String,
      enum: ['local', 'youtube', 'vimeo', 'other'],
      default: 'local',
    },
    externalUrl: { type: String, trim: true, default: null },
    storageProvider: { type: String, enum: ['local'], default: 'local' },
    storageKey: { type: String, trim: true, default: null },
    originalFileName: { type: String, trim: true, default: null },
    mimeType: { type: String, trim: true, default: null },
    sizeBytes: { type: Number, min: 0, default: 0 },
    durationSeconds: { type: Number, min: 0, default: 0 },
    processingStatus: {
      type: String,
      enum: Object.values(VIDEO_PROCESSING_STATUS),
      default: VIDEO_PROCESSING_STATUS.PENDING,
    },
    hlsMasterPath: { type: String, trim: true, default: null },
    thumbnailPath: { type: String, trim: true, default: null },
    availableQualities: { type: [String], default: [] },
    uploadedAt: { type: Date, default: null },
  },
  { _id: false }
);

const textContentSchema = new mongoose.Schema(
  {
    body: { type: String, default: '' },
    format: { type: String, enum: ['html', 'markdown'], default: 'html' },
  },
  { _id: false }
);

const LIVE_MEETING_STATUS = Object.freeze({
  NONE: 'none',
  SCHEDULED: 'scheduled',
  CREATING: 'creating',
  READY: 'ready',
  LIVE: 'live',
  ENDED: 'ended',
  CANCELLED: 'cancelled',
  FAILED: 'failed',
});

const RECORDING_STATUS = Object.freeze({
  NOT_STARTED: 'not_started',
  PROCESSING: 'processing',
  AVAILABLE: 'available',
  FAILED: 'failed',
});

const liveSessionSchema = new mongoose.Schema(
  {
    meetingProvider: { type: String, trim: true, default: '' },
    meetingUrl: { type: String, trim: true, default: '' },
    startsAt: { type: Date },
    endsAt: { type: Date },
    timezone: { type: String, trim: true, default: 'Asia/Kolkata' },
    instructions: { type: String, trim: true, default: '' },
    // ---- Day-wise live class scheduling ----
    /** Curriculum day number (1-based) for day-wise live courses */
    dayNumber: { type: Number, min: 1, default: null },
    /** Scheduled class duration in minutes (used when endsAt is not set) */
    durationMinutes: { type: Number, min: 5, max: 1440, default: null },
    /** Per-lesson override for the student join window (minutes before start) */
    joinWindowMinutes: { type: Number, min: 0, max: 240, default: null },
    /** Assigned instructor (User) hosting this session — falls back to course instructors */
    instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // ---- Provider-neutral meeting fields (Teams is the active provider) ----
    meetingId: { type: String, trim: true, default: null },
    meetingJoinUrl: { type: String, trim: true, default: null },
    /** Organizer join URL — staff only, never sent to students */
    hostMeetingUrl: { type: String, trim: true, default: null },
    meetingStatus: { type: String, enum: Object.values(LIVE_MEETING_STATUS), default: LIVE_MEETING_STATUS.NONE },
    meetingCreatedAt: { type: Date, default: null },
    meetingStartedAt: { type: Date, default: null },
    meetingEndedAt: { type: Date, default: null },
    teamsOrganizerId: { type: String, trim: true, default: null },
    teamsEventId: { type: String, trim: true, default: null },
    teamsRecordingPolicyNote: { type: String, trim: true, default: null },
    // ---- Legacy Zoom fields retained for historical records only ----
    zoomMeetingId: { type: String, trim: true, default: null },
    zoomMeetingUuid: { type: String, trim: true, default: null },
    zoomJoinUrl: { type: String, trim: true, default: null },
    /** Host start URL — SERVER ONLY, never exposed to students */
    zoomStartUrl: { type: String, trim: true, default: null },
    zoomPassword: { type: String, trim: true, default: null },
    zoomMeetingStatus: { type: String, enum: Object.values(LIVE_MEETING_STATUS), default: LIVE_MEETING_STATUS.NONE },
    zoomCreatedAt: { type: Date, default: null },
    zoomStartUrlIssuedAt: { type: Date, default: null },
    // ---- Recording ----
    recordingStatus: { type: String, enum: Object.values(RECORDING_STATUS), default: RECORDING_STATUS.NOT_STARTED },
    recordingAvailableAt: { type: Date, default: null },
  },
  { _id: false }
);

const resourceContentSchema = new mongoose.Schema(
  {
    resourceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'CourseResource' }],
    instructions: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const courseLessonSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    topicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CourseTopic',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 20000, default: '' },
    type: { type: String, enum: LESSON_TYPES, required: true },
    content: {
      textContent: { type: textContentSchema, default: () => ({ body: '', format: 'html' }) },
      video: { type: videoSchema, default: null },
      liveSession: { type: liveSessionSchema, default: null },
      resourceContent: { type: resourceContentSchema, default: null },
    },
    durationSeconds: { type: Number, min: 0, default: 0 },
    isPreview: { type: Boolean, default: false },
    isRequired: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0, min: 0 },
    scheduledAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['draft', 'published', 'archived'],
      default: 'draft',
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    deletedAt: { type: Date, default: null },
    legacy: {
      wordpressLessonId: Number,
      sourcePlatform: { type: String, enum: ['wordpress', 'native'], default: 'native' },
      migratedAt: Date,
    },
  },
  { timestamps: true, versionKey: false }
);

courseLessonSchema.index({ courseId: 1, topicId: 1, sortOrder: 1 });
courseLessonSchema.index({ courseId: 1, slug: 1 }, { unique: true });
courseLessonSchema.index({ topicId: 1, deletedAt: 1, status: 1 });

function normalizeTextContent(raw) {
  if (!raw) return { body: '', format: 'html' };
  if (typeof raw === 'string') return { body: raw, format: 'html' };
  if (raw.body != null) return { body: raw.body || '', format: raw.format || 'html' };
  // legacy Phase 2 shape stored string in content.textContent
  return { body: String(raw), format: 'html' };
}

courseLessonSchema.methods.toAdminObject = function toAdminObject({ includeStorageKey = true } = {}) {
  const text = normalizeTextContent(this.content?.textContent);
  const video = this.content?.video
    ? {
        source: this.content.video.source || 'uploaded',
        provider: this.content.video.provider || 'local',
        externalUrl: this.content.video.externalUrl || null,
        storageProvider: this.content.video.storageProvider,
        storageKey: includeStorageKey ? this.content.video.storageKey : undefined,
        originalFileName: this.content.video.originalFileName,
        mimeType: this.content.video.mimeType,
        sizeBytes: this.content.video.sizeBytes,
        durationSeconds: this.content.video.durationSeconds,
        processingStatus: this.content.video.processingStatus,
        availableQualities: this.content.video.availableQualities || [],
        hasHls: Boolean(this.content.video.hlsMasterPath),
        hasThumbnail: Boolean(this.content.video.thumbnailPath),
        uploadedAt: this.content.video.uploadedAt,
      }
    : null;

  return {
    id: this._id.toString(),
    courseId: this.courseId.toString(),
    topicId: this.topicId.toString(),
    title: this.title,
    slug: this.slug,
    description: this.description,
    type: this.type,
    content: {
      textContent: text,
      video,
      liveSession: this.content?.liveSession || null,
      resourceContent: this.content?.resourceContent
        ? {
            resourceIds: (this.content.resourceContent.resourceIds || []).map((id) =>
              id.toString()
            ),
            instructions: this.content.resourceContent.instructions || '',
          }
        : null,
    },
    durationSeconds: this.durationSeconds,
    isPreview: this.isPreview,
    isRequired: this.isRequired,
    sortOrder: this.sortOrder,
    scheduledAt: this.scheduledAt,
    status: this.status,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
    deletedAt: this.deletedAt,
  };
};

/**
 * Student-safe live session payload. NEVER includes host URLs, passwords,
 * or a raw join URL — join authorization goes through the live-session API.
 */
function toLearnerLiveSession(live) {
  if (!live) return null;
  const obj = typeof live.toObject === 'function' ? live.toObject() : { ...live };
  const status = obj.meetingStatus || obj.zoomMeetingStatus || 'none';
  return {
    meetingProvider: obj.meetingProvider || 'teams',
    startsAt: obj.startsAt || null,
    endsAt: obj.endsAt || null,
    timezone: obj.timezone || 'Asia/Kolkata',
    instructions: obj.instructions || '',
    dayNumber: obj.dayNumber ?? null,
    durationMinutes: obj.durationMinutes ?? null,
    joinWindowMinutes: obj.joinWindowMinutes ?? null,
    meetingStatus: status,
    zoomMeetingStatus: status,
    recordingStatus: obj.recordingStatus || 'not_started',
    recordingAvailableAt: obj.recordingAvailableAt || null,
    hasMeeting: Boolean(obj.meetingId || obj.meetingJoinUrl),
    hasZoomMeeting: Boolean(obj.meetingId || obj.meetingJoinUrl),
  };
}

courseLessonSchema.methods.toLearnerObject = function toLearnerObject({
  enrolled = false,
  isStaff = false,
  paymentLocked = false,
} = {}) {
  const now = new Date();
  const scheduledBlocked =
    this.scheduledAt && this.scheduledAt > now && !isStaff && !enrolled;
  const canSeeContent =
    !paymentLocked &&
    (isStaff || enrolled || (this.isPreview && this.status === 'published' && !scheduledBlocked));

  const base = {
    id: this._id.toString(),
    title: this.title,
    slug: this.slug,
    type: this.type,
    durationSeconds: this.durationSeconds,
    isPreview: this.isPreview,
    isRequired: this.isRequired,
    sortOrder: this.sortOrder,
    status: this.status,
    scheduledAt: this.scheduledAt,
    paymentLocked,
  };

  if (!canSeeContent) {
    return { ...base, locked: true };
  }

  const text = normalizeTextContent(this.content?.textContent);
  return {
    ...base,
    locked: false,
    description: this.description,
    content: {
      textContent: this.type === 'text' ? text : undefined,
      liveSession:
        this.type === 'live' && (enrolled || isStaff)
          ? toLearnerLiveSession(this.content?.liveSession)
          : this.type === 'live'
            ? {
                startsAt: this.content?.liveSession?.startsAt,
                endsAt: this.content?.liveSession?.endsAt,
                timezone: this.content?.liveSession?.timezone,
                dayNumber: this.content?.liveSession?.dayNumber ?? null,
                durationMinutes: this.content?.liveSession?.durationMinutes ?? null,
                meetingStatus: this.content?.liveSession?.meetingStatus || this.content?.liveSession?.zoomMeetingStatus || 'none',
                zoomMeetingStatus: this.content?.liveSession?.meetingStatus || this.content?.liveSession?.zoomMeetingStatus || 'none',
                recordingStatus: this.content?.liveSession?.recordingStatus || 'not_started',
              }
            : undefined,
      video:
        this.type === 'video'
          ? {
              source: this.content?.video?.source,
              provider: this.content?.video?.provider,
              processingStatus: this.content?.video?.processingStatus,
              durationSeconds: this.content?.video?.durationSeconds,
              availableQualities: this.content?.video?.availableQualities || [],
              externalUrl:
                this.content?.video?.source === 'external' && (enrolled || isStaff || this.isPreview)
                  ? this.content.video.externalUrl
                  : undefined,
            }
          : undefined,
      resourceContent: this.type === 'resource' ? this.content?.resourceContent : undefined,
    },
  };
};

// Back-compat alias used by Phase 2 public APIs
courseLessonSchema.methods.toPublicObject = function toPublicObject(opts = {}) {
  return this.toLearnerObject({
    enrolled: Boolean(opts.enrolled),
    isStaff: false,
  });
};

export const CourseLesson = mongoose.model('CourseLesson', courseLessonSchema);
export { LIVE_MEETING_STATUS, RECORDING_STATUS, toLearnerLiveSession };