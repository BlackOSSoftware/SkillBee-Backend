import mongoose from 'mongoose';

/**
 * Live class attendance records. One row per join session.
 * studentId is null for external/guest participants that do not match an enrolled student.
 */
export const ATTENDANCE_STATUS = Object.freeze({
  JOINED: 'joined',
  LEFT: 'left',
  PARTIAL: 'partial',
});

const liveAttendanceSchema = new mongoose.Schema(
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
    provider: { type: String, trim: true, default: 'teams' },
    meetingId: { type: String, trim: true, default: '', index: true },
    zoomMeetingId: { type: String, trim: true, default: '', index: true },
    zoomMeetingUuid: { type: String, trim: true, default: '' },
    /** SkillBee user when the participant email matches a student account. */
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    /** Provider-reported participant identity (email/name) for guests. */
    participantEmail: { type: String, trim: true, lowercase: true, default: '' },
    participantName: { type: String, trim: true, default: '' },
    joinTime: { type: Date, default: null },
    leaveTime: { type: Date, default: null },
    durationSeconds: { type: Number, min: 0, default: 0 },
    status: {
      type: String,
      enum: Object.values(ATTENDANCE_STATUS),
      default: ATTENDANCE_STATUS.JOINED,
    },
    source: { type: String, enum: ['webhook', 'report'], default: 'webhook' },
    /** Dedup key: lesson+participant+joinTime bucket. */
    dedupeKey: { type: String, required: true },
  },
  { timestamps: true, versionKey: false }
);

liveAttendanceSchema.index({ dedupeKey: 1 }, { unique: true });
liveAttendanceSchema.index({ lessonId: 1, studentId: 1 });
liveAttendanceSchema.index({ courseId: 1, createdAt: -1 });

liveAttendanceSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    lessonId: this.lessonId.toString(),
    courseId: this.courseId.toString(),
    studentId: this.studentId ? this.studentId.toString() : null,
    participantEmail: this.participantEmail,
    participantName: this.participantName,
    joinTime: this.joinTime,
    leaveTime: this.leaveTime,
    durationSeconds: this.durationSeconds,
    status: this.status,
    source: this.source,
    createdAt: this.createdAt,
  };
};

export const LiveAttendance = mongoose.model('LiveAttendance', liveAttendanceSchema);
