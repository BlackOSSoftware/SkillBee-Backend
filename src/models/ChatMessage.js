import mongoose from 'mongoose';

export const CHAT_MESSAGE_STATUS = Object.freeze({
  SENT: 'sent',
  DELIVERED: 'delivered',
  READ: 'read',
});

/**
 * senderKind groups the sender for UI display:
 *  - student / instructor → direct participant
 *  - support → admin or super_admin replying on behalf of SkillBee Support
 *    (actual senderId + senderRole are always stored for auditing)
 */
export const CHAT_SENDER_KINDS = Object.freeze({
  STUDENT: 'student',
  INSTRUCTOR: 'instructor',
  SUPPORT: 'support',
});

const chatMessageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChatConversation',
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    /** Actual role slug at send time (audit). */
    senderRole: { type: String, required: true, trim: true, maxlength: 60 },
    /** Display grouping for receivers. */
    senderKind: {
      type: String,
      enum: Object.values(CHAT_SENDER_KINDS),
      required: true,
    },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    /** Client-generated id for optimistic-UI dedup across retries/reconnects. */
    clientMessageId: { type: String, trim: true, maxlength: 80, default: null },
    status: {
      type: String,
      enum: Object.values(CHAT_MESSAGE_STATUS),
      default: CHAT_MESSAGE_STATUS.SENT,
      index: true,
    },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

chatMessageSchema.index({ conversationId: 1, createdAt: 1, _id: 1 });
/** Dedup: one message per sender per clientMessageId within a conversation. */
chatMessageSchema.index(
  { conversationId: 1, senderId: 1, clientMessageId: 1 },
  { unique: true, partialFilterExpression: { clientMessageId: { $type: 'string' } } }
);

chatMessageSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    conversationId: this.conversationId?.toString?.() || String(this.conversationId),
    senderId: this.senderId?.toString?.() || String(this.senderId),
    senderRole: this.senderRole,
    senderKind: this.senderKind,
    content: this.content,
    clientMessageId: this.clientMessageId,
    status: this.status,
    deliveredAt: this.deliveredAt,
    readAt: this.readAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
