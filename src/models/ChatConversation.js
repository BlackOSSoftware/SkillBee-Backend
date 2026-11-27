import mongoose from 'mongoose';

export const CHAT_CONVERSATION_KINDS = Object.freeze({
  STUDENT_INSTRUCTOR: 'student_instructor',
  STUDENT_SUPPORT: 'student_support',
  /** Non-course chat between a student and the support team. */
  GENERAL: 'general',
});

export const CHAT_CONVERSATION_STATUS = Object.freeze({
  ACTIVE: 'active',
  CLOSED: 'closed',
});

const chatConversationSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null,
      index: true,
    },
    kind: {
      type: String,
      enum: Object.values(CHAT_CONVERSATION_KINDS),
      required: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    /** Null for student_support conversations (counterpart is the admin/support pool). */
    instructorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(CHAT_CONVERSATION_STATUS),
      default: CHAT_CONVERSATION_STATUS.ACTIVE,
      index: true,
    },
    lastMessageAt: { type: Date, default: null },
    lastMessagePreview: { type: String, default: '', maxlength: 200 },
    /** Per-side unread counters. `support` bucket is shared by admin/super_admin staff. */
    unread: {
      student: { type: Number, min: 0, default: 0 },
      instructor: { type: Number, min: 0, default: 0 },
      support: { type: Number, min: 0, default: 0 },
    },
  },
  { timestamps: true, versionKey: false }
);

/** One conversation per student per course per kind. */
chatConversationSchema.index(
  { courseId: 1, studentId: 1, kind: 1 },
  { unique: true }
);
chatConversationSchema.index({ instructorId: 1, status: 1, lastMessageAt: -1 });
chatConversationSchema.index({ studentId: 1, status: 1, lastMessageAt: -1 });
chatConversationSchema.index({ lastMessageAt: -1 });

chatConversationSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    courseId: this.courseId ? this.courseId.toString() : null,
    kind: this.kind,
    studentId: this.studentId?.toString?.() || String(this.studentId),
    instructorId: this.instructorId?.toString?.() || null,
    status: this.status,
    lastMessageAt: this.lastMessageAt,
    lastMessagePreview: this.lastMessagePreview,
    unread: this.unread || { student: 0, instructor: 0, support: 0 },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const ChatConversation = mongoose.model('ChatConversation', chatConversationSchema);
