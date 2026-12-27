import mongoose from 'mongoose';

/**
 * Live class recording metadata per lesson.
 * Teams recordings are downloaded into SkillBee storage. Legacy Zoom fields
 * are retained so historical recording rows are not destroyed.
 */
export const LIVE_RECORDING_STATUS = Object.freeze({
  PROCESSING: 'processing',
  AVAILABLE: 'available',
  FAILED: 'failed',
});

const recordingFileSchema = new mongoose.Schema(
  {
    zoomFileId: { type: String, trim: true, default: '' },
    fileType: { type: String, trim: true, default: '' }, // e.g. MP4, M4A, CHAT
    fileExtension: { type: String, trim: true, default: '' },
    fileSizeBytes: { type: Number, min: 0, default: 0 },
    playUrl: { type: String, trim: true, default: '' }, // Zoom share page (may expire)
    downloadUrl: { type: String, trim: true, default: '' }, // expiring — refreshed on demand
    recordingStart: { type: Date, default: null },
    recordingEnd: { type: Date, default: null },
  },
  { _id: false }
);

const liveRecordingSchema = new mongoose.Schema(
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
    provider: { type: String, trim: true, default: 'teams', index: true },
    meetingId: { type: String, trim: true, default: '', index: true },
    providerRecordingId: { type: String, trim: true, default: '' },
    storageProvider: { type: String, trim: true, default: '' },
    storageKey: { type: String, trim: true, default: '' },
    mimeType: { type: String, trim: true, default: '' },
    uploadStatus: {
      type: String,
      enum: ['pending', 'uploading', 'stored', 'failed'],
      default: 'pending',
    },
    zoomMeetingId: { type: String, trim: true, default: '', index: true },
    zoomMeetingUuid: { type: String, trim: true, default: '' },
    zoomRecordingId: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: Object.values(LIVE_RECORDING_STATUS),
      default: LIVE_RECORDING_STATUS.PROCESSING,
      index: true,
    },
    /** Preferred playable file (MP4) chosen from recordingFiles. */
    playFileId: { type: String, trim: true, default: '' },
    files: { type: [recordingFileSchema], default: [] },
    durationSeconds: { type: Number, min: 0, default: 0 },
    totalSizeBytes: { type: Number, min: 0, default: 0 },
    availableAt: { type: Date, default: null },
    /** Zoom-side retention/expiry when known. */
    expiresAt: { type: Date, default: null },
    /** Set once the recording-ready notification has been dispatched. */
    notifiedAt: { type: Date, default: null },
    lastSyncedAt: { type: Date, default: null },
    lastError: { type: String, trim: true, default: null, maxlength: 2000 },
  },
  { timestamps: true, versionKey: false }
);

liveRecordingSchema.index({ lessonId: 1, zoomMeetingUuid: 1 }, { unique: true });
liveRecordingSchema.index({ lessonId: 1, providerRecordingId: 1 });

liveRecordingSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    lessonId: this.lessonId.toString(),
    courseId: this.courseId.toString(),
    zoomMeetingId: this.zoomMeetingId,
    status: this.status,
    playFileId: this.playFileId,
    files: (this.files || []).map((f) => ({
      zoomFileId: f.zoomFileId,
      fileType: f.fileType,
      fileExtension: f.fileExtension,
      fileSizeBytes: f.fileSizeBytes,
      playUrl: f.playUrl,
      recordingStart: f.recordingStart,
      recordingEnd: f.recordingEnd,
    })),
    durationSeconds: this.durationSeconds,
    totalSizeBytes: this.totalSizeBytes,
    availableAt: this.availableAt,
    expiresAt: this.expiresAt,
    createdAt: this.createdAt,
  };
};

export const LiveRecording = mongoose.model('LiveRecording', liveRecordingSchema);
