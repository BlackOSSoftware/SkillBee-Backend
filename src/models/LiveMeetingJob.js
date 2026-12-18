import mongoose from 'mongoose';

/**
 * DB-backed, restart-safe scheduler jobs for live classes.
 * Each job is claimed atomically (pending → processing) so multiple
 * backend instances / restarts never double-execute.
 */
export const LIVE_JOB_TYPES = Object.freeze({
  CREATE_MEETING: 'create_meeting',
  NOTIFY_READY: 'notify_ready',
  NOTIFY_REMINDER: 'notify_reminder',
  NOTIFY_STARTED: 'notify_started',
  NOTIFY_COMPLETED: 'notify_completed',
  SYNC_STATUS: 'sync_status',
  SYNC_RECORDING: 'sync_recording',
});

export const LIVE_JOB_STATUS = Object.freeze({
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
});

const liveMeetingJobSchema = new mongoose.Schema(
  {
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CourseLesson',
      required: true,
      index: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    type: { type: String, enum: Object.values(LIVE_JOB_TYPES), required: true },
    /** When the job should run (UTC). */
    scheduledFor: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: Object.values(LIVE_JOB_STATUS),
      default: LIVE_JOB_STATUS.PENDING,
      index: true,
    },
    /** Unique per lesson+type — prevents duplicate jobs/meetings/notifications. */
    dedupeKey: { type: String, required: true, unique: true },
    attempts: { type: Number, min: 0, default: 0 },
    maxAttempts: { type: Number, min: 1, default: 5 },
    lastError: { type: String, trim: true, default: null, maxlength: 2000 },
    payload: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    processedAt: { type: Date, default: null },
    claimedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

liveMeetingJobSchema.index({ status: 1, scheduledFor: 1 });
liveMeetingJobSchema.index({ lessonId: 1, type: 1 });

liveMeetingJobSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    lessonId: this.lessonId.toString(),
    courseId: this.courseId.toString(),
    type: this.type,
    scheduledFor: this.scheduledFor,
    status: this.status,
    attempts: this.attempts,
    lastError: this.lastError,
    processedAt: this.processedAt,
    createdAt: this.createdAt,
  };
};

export const LiveMeetingJob = mongoose.model('LiveMeetingJob', liveMeetingJobSchema);
