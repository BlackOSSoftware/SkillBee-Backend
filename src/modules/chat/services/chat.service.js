import mongoose from 'mongoose';
import { PERMISSIONS, ROLE_SLUGS } from '../../../config/security.js';
import { AppError } from '../../../utils/AppError.js';
import { buildPagination, getSkip } from '../../../utils/pagination.js';
import { ChatConversation, CHAT_CONVERSATION_KINDS, CHAT_CONVERSATION_STATUS } from '../../../models/ChatConversation.js';
import { ChatMessage, CHAT_MESSAGE_STATUS, CHAT_SENDER_KINDS } from '../../../models/ChatMessage.js';
import { Course } from '../../../models/Course.js';
import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { User } from '../../../models/User.js';
import { emitToConversation, emitToStaff, emitToUser } from '../../../socket/socketHub.js';
import { notifyUser } from '../../notifications/services/notification.service.js';

const SUPPORT_DISPLAY = Object.freeze({
  id: null,
  name: 'SkillBee Support',
  firstName: 'SkillBee',
  lastName: 'Support',
  profileImage: null,
  role: 'support',
});

const ENROLLMENT_ACTIVE_STATUSES = ['active', 'completed'];
const MAX_MESSAGE_LENGTH = 4000;

function isAdminRole(user) {
  const slug = user?.roleId?.slug || user?.role?.slug;
  return slug === ROLE_SLUGS.ADMIN || slug === ROLE_SLUGS.SUPER_ADMIN;
}

function isInstructor(user) {
  return (user?.roleId?.slug || user?.role?.slug) === ROLE_SLUGS.INSTRUCTOR;
}

/**
 * General (non-course) chats are super-admin-only by default.
 * Any other staff role needs the `chat.general.access` permission, which the
 * super admin assigns through role management.
 */
function hasGeneralChatAccess(user) {
  const slug = user?.roleId?.slug || user?.role?.slug;
  if (slug === ROLE_SLUGS.SUPER_ADMIN) return true;
  const perms = user?.roleId?.permissions || user?.role?.permissions || [];
  return Array.isArray(perms) && perms.includes(PERMISSIONS.CHAT_GENERAL_ACCESS);
}

function userDisplay(user) {
  if (!user) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return {
    id: user._id.toString(),
    name: name || user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    profileImage: user.profileImage || null,
    role: user.roleId?.slug || null,
  };
}

function primaryInstructor(course) {
  const ids = course?.instructorIds || [];
  if (!ids.length) return null;
  // Populated docs have email/status; raw ObjectIds do not (treated as usable).
  for (const entry of ids) {
    if (typeof entry !== 'object' || entry === null) return entry;
    if (entry.deletedAt) continue;
    if (entry.status && entry.status !== 'active') continue;
    return entry;
  }
  return null;
}

/**
 * Decide who a student talks to for a course:
 *  - assigned instructor with chatEnabled → student_instructor
 *  - otherwise → student_support (SkillBee Support team)
 */
function resolveCounterpart(course, instructorUser) {
  if (instructorUser && instructorUser.chatEnabled !== false) {
    return { kind: CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR, instructor: instructorUser };
  }
  return { kind: CHAT_CONVERSATION_KINDS.STUDENT_SUPPORT, instructor: null };
}

async function getCourseWithInstructor(courseId) {
  return Course.findOne({ _id: courseId, deletedAt: null })
    .populate({ path: 'instructorIds', select: 'firstName lastName email profileImage chatEnabled roleId status deletedAt' })
    .lean();
}

async function assertStudentEnrolled(studentId, courseId) {
  const enrollment = await CourseEnrollment.findOne({
    studentId,
    courseId,
    status: { $in: ENROLLMENT_ACTIVE_STATUSES },
    deletedAt: null,
  }).lean();
  if (!enrollment) {
    throw new AppError('You are not enrolled in this course', 403, 'NOT_ENROLLED');
  }
  return enrollment;
}

async function findOrCreateConversation({ courseId, studentId, kind, instructorId }) {
  try {
    return await ChatConversation.findOneAndUpdate(
      { courseId, studentId, kind },
      {
        $setOnInsert: {
          courseId,
          studentId,
          kind,
          instructorId: instructorId || null,
          status: CHAT_CONVERSATION_STATUS.ACTIVE,
          unread: { student: 0, instructor: 0, support: 0 },
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    // Unique-index race: another request created it first — fetch instead.
    if (err?.code === 11000) {
      return ChatConversation.findOne({ courseId, studentId, kind });
    }
    throw err;
  }
}

/**
 * Student: list enrolled courses with their chat counterpart + conversation state.
 * Does NOT create conversations — they are created lazily on open.
 */
export async function listStudentChats(user) {
  const enrollments = await CourseEnrollment.find({
    studentId: user._id,
    status: { $in: ENROLLMENT_ACTIVE_STATUSES },
    deletedAt: null,
  })
    .select('courseId enrolledAt')
    .sort({ enrolledAt: -1 })
    .lean();

  const courseIds = enrollments.map((e) => e.courseId);
  const [courses, conversations] = await Promise.all([
    Course.find({ _id: { $in: courseIds }, deletedAt: null })
      .select('title slug thumbnail instructorIds status chatEnabled')
      .populate({ path: 'instructorIds', select: 'firstName lastName email profileImage chatEnabled roleId status deletedAt' })
      .lean(),
    ChatConversation.find({ studentId: user._id, courseId: { $in: courseIds } }).lean(),
  ]);

  const courseMap = new Map(courses.map((c) => [c._id.toString(), c]));
  const convMap = new Map();
  for (const conv of conversations) {
    convMap.set(`${conv.courseId.toString()}:${conv.kind}`, conv);
  }

  const data = [];
  for (const enr of enrollments) {
    const course = courseMap.get(enr.courseId.toString());
    if (!course) continue;
    // Course chat disabled → hidden entirely for students (admin still sees it).
    if (course.chatEnabled === false) continue;
    const instructor = primaryInstructor(course);
    const { kind } = resolveCounterpart(course, instructor);
    const conv = convMap.get(`${course._id.toString()}:${kind}`);
    const counterpart =
      kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR && instructor
        ? userDisplay(instructor)
        : SUPPORT_DISPLAY;

    data.push({
      course: {
        id: course._id.toString(),
        title: course.title,
        slug: course.slug,
        thumbnail: course.thumbnail || null,
      },
      kind,
      counterpart,
      conversationId: conv?._id.toString() || null,
      status: conv?.status || null,
      lastMessageAt: conv?.lastMessageAt || null,
      lastMessagePreview: conv?.lastMessagePreview || '',
      unreadCount: conv?.unread?.student || 0,
      chatEnabled: course.chatEnabled !== false,
    });
  }

  // General (non-course) support chat summary for the pinned list entry.
  const generalConv = await ChatConversation.findOne({
    studentId: user._id,
    kind: CHAT_CONVERSATION_KINDS.GENERAL,
    status: CHAT_CONVERSATION_STATUS.ACTIVE,
  }).lean();
  const general = {
    conversationId: generalConv?._id.toString() || null,
    status: generalConv?.status || null,
    lastMessageAt: generalConv?.lastMessageAt || null,
    lastMessagePreview: generalConv?.lastMessagePreview || '',
    unreadCount: generalConv?.unread?.student || 0,
  };

  return { data, general };
}

/**
 * Student: get-or-create the conversation for an enrolled course.
 * Returns conversation + counterpart profile.
 */
export async function getOrCreateCourseConversation(user, courseId) {
  await assertStudentEnrolled(user._id, courseId);
  const course = await getCourseWithInstructor(courseId);
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');
  if (course.chatEnabled === false) {
    throw new AppError('Messaging is disabled for this course', 403, 'COURSE_CHAT_DISABLED');
  }

  const instructor = primaryInstructor(course);
  const { kind } = resolveCounterpart(course, instructor);
  const conv = await findOrCreateConversation({
    courseId: course._id,
    studentId: user._id,
    kind,
    instructorId: kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR ? instructor._id : null,
  });

  const counterpart =
    kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR && instructor
      ? userDisplay(instructor)
      : SUPPORT_DISPLAY;

  return {
    conversation: conv.toSafeObject(),
    course: {
      id: course._id.toString(),
      title: course.title,
      slug: course.slug,
      thumbnail: course.thumbnail || null,
    },
    kind,
    counterpart,
    instructorChatEnabled: Boolean(instructor?.chatEnabled !== false),
    chatEnabled: course.chatEnabled !== false,
  };
}

/**
 * Student: get-or-create the general (non-course) support conversation.
 * Always available to students — no enrollment required.
 */
export async function getOrCreateGeneralConversation(user) {
  const conv = await findOrCreateConversation({
    courseId: null,
    studentId: user._id,
    kind: CHAT_CONVERSATION_KINDS.GENERAL,
    instructorId: null,
  });

  return {
    conversation: conv.toSafeObject(),
    course: null,
    kind: CHAT_CONVERSATION_KINDS.GENERAL,
    counterpart: SUPPORT_DISPLAY,
    instructorChatEnabled: false,
    chatEnabled: true,
  };
}

/**
 * Authorize a user against a conversation. Returns { conv, course, viewer }.
 * viewer: 'student' | 'instructor' | 'staff'
 */
export async function authorizeConversation(user, conversationId) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }
  const conv = await ChatConversation.findById(conversationId);
  if (!conv || conv.status !== CHAT_CONVERSATION_STATUS.ACTIVE) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }
  // General chats have no course — skip the course lookup entirely.
  const course = conv.courseId ? await getCourseWithInstructor(conv.courseId) : null;
  if (conv.courseId && !course) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }
  // Course chat disabled → invisible to students/instructors; admins keep access.
  if (course && course.chatEnabled === false && !isAdminRole(user)) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }

  const slug = user.roleId?.slug || user.role?.slug;
  const uid = user._id.toString();

  // General chats: student owner, or staff with chat.general.access.
  if (conv.kind === CHAT_CONVERSATION_KINDS.GENERAL) {
    if (slug === ROLE_SLUGS.STUDENT) {
      if (conv.studentId.toString() !== uid) {
        throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
      }
      return { conv, course: null, viewer: 'student' };
    }
    if ((slug === ROLE_SLUGS.ADMIN || slug === ROLE_SLUGS.SUPER_ADMIN || slug === ROLE_SLUGS.INSTRUCTOR) && hasGeneralChatAccess(user)) {
      return { conv, course: null, viewer: 'staff' };
    }
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }

  if (slug === ROLE_SLUGS.STUDENT) {
    if (conv.studentId.toString() !== uid) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    // Student must still be enrolled to keep access.
    await assertStudentEnrolled(user._id, conv.courseId);
    return { conv, course, viewer: 'student' };
  }

  if (slug === ROLE_SLUGS.INSTRUCTOR) {
    if (conv.kind !== CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    // Must still be assigned to the course and have chat permission.
    // (conv.instructorId may be stale after reassignment — the course is the source of truth.)
    const assigned = (course.instructorIds || []).some(
      (id) => (id._id || id).toString() === uid
    );
    if (!assigned) throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    if (user.chatEnabled === false) {
      throw new AppError('Student chat is disabled for your account', 403, 'CHAT_DISABLED');
    }
    return { conv, course, viewer: 'instructor' };
  }

  if (isAdminRole(user)) {
    return { conv, course, viewer: 'staff' };
  }

  throw new AppError('Insufficient permissions', 403, 'FORBIDDEN');
}

/**
 * Lightweight membership check for high-frequency socket events (typing).
 * Returns the conversation doc; throws 404/403 like authorizeConversation.
 */
export async function assertChatParticipant(user, conversationId) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }
  const conv = await ChatConversation.findById(conversationId)
    .select('studentId instructorId kind status courseId')
    .lean();
  if (!conv || conv.status !== CHAT_CONVERSATION_STATUS.ACTIVE) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }

  const slug = user.roleId?.slug || user.role?.slug;
  const uid = user._id.toString();

  if (slug === ROLE_SLUGS.STUDENT) {
    if (conv.studentId.toString() !== uid) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    return conv;
  }
  if (slug === ROLE_SLUGS.INSTRUCTOR) {
    if (conv.kind === CHAT_CONVERSATION_KINDS.GENERAL) {
      if (hasGeneralChatAccess(user)) return conv;
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    if (conv.kind !== CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    // Same source of truth as authorizeConversation: current course assignment + chat enabled.
    const course = await Course.findById(conv.courseId).select('instructorIds chatEnabled deletedAt').lean();
    if (!course || course.deletedAt || course.chatEnabled === false) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    const assigned = (course.instructorIds || []).some((id) => id.toString() === uid);
    if (!assigned) throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    return conv;
  }
  if (isAdminRole(user)) {
    if (conv.kind === CHAT_CONVERSATION_KINDS.GENERAL && !hasGeneralChatAccess(user)) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    return conv;
  }
  throw new AppError('Insufficient permissions', 403, 'FORBIDDEN');
}

/** Hydrate a conversation for API/socket payloads with course + participant profiles. */
async function hydrateConversation(conv, viewer) {
  const [course, student, instructor] = await Promise.all([
    conv.courseId ? Course.findById(conv.courseId).select('title slug thumbnail').lean() : Promise.resolve(null),
    User.findById(conv.studentId).select('firstName lastName email profileImage roleId').populate('roleId', 'slug').lean(),
    conv.instructorId
      ? User.findById(conv.instructorId).select('firstName lastName email profileImage roleId chatEnabled').populate('roleId', 'slug').lean()
      : Promise.resolve(null),
  ]);

  const counterpart =
    conv.kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR && instructor
      ? userDisplay(instructor)
      : SUPPORT_DISPLAY;

  // `support` is the staff (admin) bucket for every conversation kind, so an
  // admin reading an instructor chat clears their own badge, not the instructor's.
  const unreadForViewer =
    viewer === 'student'
      ? conv.unread?.student || 0
      : viewer === 'instructor'
        ? conv.unread?.instructor || 0
        : conv.unread?.support || 0;

  return {
    ...conv.toSafeObject(),
    course: course
      ? { id: course._id.toString(), title: course.title, slug: course.slug, thumbnail: course.thumbnail || null }
      : null,
    student: userDisplay(student),
    instructor: instructor ? userDisplay(instructor) : null,
    counterpart,
    unreadForViewer,
  };
}

export async function getConversationPayload(user, conversationId) {
  const { conv, viewer } = await authorizeConversation(user, conversationId);
  return hydrateConversation(conv, viewer);
}

/**
 * List messages with cursor pagination (newest-first query, returned ascending).
 * `before` = ISO timestamp or message id of the oldest loaded message.
 */
export async function listMessages(user, conversationId, { before, limit = 50 } = {}) {
  const { conv } = await authorizeConversation(user, conversationId);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));

  const filter = { conversationId: conv._id };
  if (before) {
    const beforeId = mongoose.Types.ObjectId.isValid(before) ? before : null;
    if (beforeId) {
      // Cursor by _id alone is enough — ObjectId embeds a timestamp and ordering
      // is monotonic for our insert pattern.
      filter._id = { $lt: beforeId };
    }
  }

  const rows = await ChatMessage.find(filter)
    .sort({ _id: -1 })
    .limit(safeLimit + 1)
    .lean();

  const hasMore = rows.length > safeLimit;
  const page = hasMore ? rows.slice(0, safeLimit) : rows;
  const messages = page.reverse().map((m) => ChatMessage.hydrate(m).toSafeObject());

  // Mark delivered for the reader (not for own messages).
  const now = new Date();
  await ChatMessage.updateMany(
    {
      conversationId: conv._id,
      senderId: { $ne: user._id },
      status: { $in: [CHAT_MESSAGE_STATUS.SENT, CHAT_MESSAGE_STATUS.DELIVERED] },
    },
    { $set: { status: CHAT_MESSAGE_STATUS.DELIVERED, deliveredAt: now } }
  );

  return {
    data: messages,
    pagination: {
      hasMore,
      nextBefore: hasMore ? page[page.length - 1]._id.toString() : null,
    },
  };
}

function senderKindFor(user, viewer) {
  if (viewer === 'student') return CHAT_SENDER_KINDS.STUDENT;
  if (viewer === 'instructor') return CHAT_SENDER_KINDS.INSTRUCTOR;
  return CHAT_SENDER_KINDS.SUPPORT;
}

/**
 * Core send path shared by REST and socket.
 * Returns { message, conversation, duplicate }.
 */
export async function sendMessage(user, conversationId, { content, clientMessageId } = {}) {
  const text = String(content || '').trim();
  if (!text) throw new AppError('Message cannot be empty', 400, 'MESSAGE_EMPTY');
  if (text.length > MAX_MESSAGE_LENGTH) {
    throw new AppError(`Message too long (max ${MAX_MESSAGE_LENGTH} characters)`, 400, 'MESSAGE_TOO_LONG');
  }

  const { conv, course, viewer } = await authorizeConversation(user, conversationId);

  // Course-level chat kill-switch: history stays readable, sending is blocked.
  if (course && course.chatEnabled === false) {
    throw new AppError('Messaging is disabled for this course', 403, 'COURSE_CHAT_DISABLED');
  }

  // Permission re-checks that depend on current state.
  if (viewer === 'student' && conv.kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR) {
    const instructor = conv.instructorId
      ? await User.findById(conv.instructorId).select('chatEnabled').lean()
      : null;
    if (instructor && instructor.chatEnabled === false) {
      throw new AppError(
        'This instructor is not accepting student messages. Please use the course support chat.',
        403,
        'INSTRUCTOR_CHAT_DISABLED'
      );
    }
  }

  // Dedup: same clientMessageId from same sender → return existing.
  if (clientMessageId) {
    const existing = await ChatMessage.findOne({
      conversationId: conv._id,
      senderId: user._id,
      clientMessageId: String(clientMessageId).slice(0, 80),
    }).lean();
    if (existing) {
      return { message: ChatMessage.hydrate(existing).toSafeObject(), conversation: conv, duplicate: true };
    }
  }

  const senderKind = senderKindFor(user, viewer);
  const message = await ChatMessage.create({
    conversationId: conv._id,
    senderId: user._id,
    senderRole: user.roleId?.slug || 'unknown',
    senderKind,
    content: text,
    clientMessageId: clientMessageId ? String(clientMessageId).slice(0, 80) : null,
    status: CHAT_MESSAGE_STATUS.SENT,
  });

  // Update conversation preview + unread counters.
  const preview = text.length > 200 ? `${text.slice(0, 200)}…` : text;
  // Dotted paths — a bare `{ student: 1 }` is stripped by strict mode and never counts.
  const unreadInc = {};
  if (viewer === 'student') {
    unreadInc['unread.support'] = 1;
    if (conv.kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR) unreadInc['unread.instructor'] = 1;
  } else {
    unreadInc['unread.student'] = 1;
  }
  const updatedConv = await ChatConversation.findByIdAndUpdate(
    conv._id,
    {
      $set: { lastMessageAt: message.createdAt, lastMessagePreview: preview },
      $inc: unreadInc,
    },
    { new: true }
  );

  const payload = message.toSafeObject();
  const convPayload = await hydrateConversation(updatedConv, viewer);

  // Realtime fan-out.
  emitToConversation(conv._id.toString(), 'chat:message', {
    conversation: convPayload,
    message: payload,
  });
  // List-level updates for direct participants.
  emitToUser(conv.studentId.toString(), 'chat:conversation', convPayload);
  if (conv.instructorId) emitToUser(conv.instructorId.toString(), 'chat:conversation', convPayload);
  // Admins monitor every conversation, instructor chats included.
  emitToStaff('chat:conversation', convPayload);

  // In-app notification for the direct counterpart (instructor convs only —
  // support convs would spam every admin; socket + unread cover them).
  if (viewer === 'student' && conv.kind === CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR && conv.instructorId) {
    const senderName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
    notifyUser({
      recipientId: conv.instructorId,
      recipientRole: 'instructor',
      title: 'New student message',
      message: `${senderName}: ${preview}`,
      type: 'chat_message',
      category: 'chat',
      data: { conversationId: conv._id.toString(), courseId: conv.courseId.toString() },
      createdBy: user._id,
      eventKey: `chatmsg:${message._id.toString()}`,
      channels: { inApp: true, push: true },
    }).catch(() => {});
  }

  return { message: payload, conversation: convPayload, duplicate: false };
}

/** Mark all incoming messages in a conversation as read for the current user. */
export async function markConversationRead(user, conversationId) {
  const { conv, viewer } = await authorizeConversation(user, conversationId);
  const now = new Date();

  await ChatMessage.updateMany(
    {
      conversationId: conv._id,
      senderId: { $ne: user._id },
      status: { $ne: CHAT_MESSAGE_STATUS.READ },
    },
    { $set: { status: CHAT_MESSAGE_STATUS.READ, readAt: now } }
  );

  const bucket = viewer === 'student' ? 'student' : viewer === 'instructor' ? 'instructor' : 'support';
  const updatedConv = await ChatConversation.findByIdAndUpdate(
    conv._id,
    { $set: { [`unread.${bucket}`]: 0 } },
    { new: true }
  );

  const convPayload = await hydrateConversation(updatedConv, viewer);
  emitToConversation(conv._id.toString(), 'chat:read', {
    conversationId: conv._id.toString(),
    readerId: user._id.toString(),
    viewer,
    readAt: now,
  });
  emitToUser(conv.studentId.toString(), 'chat:conversation', convPayload);
  if (conv.instructorId) emitToUser(conv.instructorId.toString(), 'chat:conversation', convPayload);
  emitToStaff('chat:conversation', convPayload);

  return { conversation: convPayload };
}

/**
 * Staff conversation list.
 *  - admin / super_admin → all conversations, searchable
 *  - instructor → only own student_instructor conversations
 */
export async function listStaffConversations(user, query = {}) {
  const slug = user.roleId?.slug || user.role?.slug;
  const canSeeGeneral = hasGeneralChatAccess(user);
  const filter = {};

  if (slug === ROLE_SLUGS.INSTRUCTOR) {
    if (user.chatEnabled === false) return { data: [], pagination: buildPagination({ ...query, total: 0 }) };

    // Only courses the instructor is CURRENTLY assigned to, with chat enabled.
    // (conv.instructorId goes stale after reassignment — the course is the source of truth.)
    const assignedCourses = await Course.find({
      instructorIds: user._id,
      deletedAt: null,
      chatEnabled: { $ne: false },
    })
      .select('_id')
      .lean();
    const courseIds = assignedCourses.map((c) => c._id);

    const scopeOr = [];
    if (courseIds.length) {
      scopeOr.push({ courseId: { $in: courseIds }, kind: CHAT_CONVERSATION_KINDS.STUDENT_INSTRUCTOR });
    }
    if (canSeeGeneral) {
      scopeOr.push({ kind: CHAT_CONVERSATION_KINDS.GENERAL });
    }
    if (!scopeOr.length) {
      return { data: [], pagination: buildPagination({ ...query, total: 0 }) };
    }
    // Kept in $and so the search $or below can't widen the scope.
    filter.$and = [{ $or: scopeOr }];
  } else if (!isAdminRole(user)) {
    throw new AppError('Insufficient permissions', 403, 'FORBIDDEN');
  } else if (!canSeeGeneral) {
    // Admins without the grant never see general chats.
    filter.kind = { $ne: CHAT_CONVERSATION_KINDS.GENERAL };
  }

  if (query.status) filter.status = query.status;
  if (query.kind) {
    if (query.kind === CHAT_CONVERSATION_KINDS.GENERAL && !canSeeGeneral) {
      // Explicit general filter without the grant → empty result, never widen access.
      filter.kind = { $in: [] };
    } else {
      filter.kind = query.kind;
    }
  }
  if (query.courseId && mongoose.Types.ObjectId.isValid(query.courseId)) {
    filter.courseId = query.courseId;
  }

  // Search: match student/instructor name-or-email, or course title.
  const q = String(query.q || '').trim();
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [students, instructors, courses] = await Promise.all([
      User.find({ $or: [{ firstName: rx }, { lastName: rx }, { email: rx }] }).select('_id').limit(200).lean(),
      User.find({ $or: [{ firstName: rx }, { lastName: rx }, { email: rx }] }).select('_id').limit(200).lean(),
      Course.find({ title: rx, deletedAt: null }).select('_id').limit(100).lean(),
    ]);
    filter.$or = [
      { studentId: { $in: students.map((u) => u._id) } },
      { instructorId: { $in: instructors.map((u) => u._id) } },
      { courseId: { $in: courses.map((c) => c._id) } },
    ];
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));

  const [rows, total] = await Promise.all([
    ChatConversation.find(filter)
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .skip(getSkip({ page, limit }))
      .limit(limit)
      .lean(),
    ChatConversation.countDocuments(filter),
  ]);

  const viewer = slug === ROLE_SLUGS.INSTRUCTOR ? 'instructor' : 'staff';
  const data = await Promise.all(
    rows.map((c) => hydrateConversation(ChatConversation.hydrate(c), c.kind === CHAT_CONVERSATION_KINDS.GENERAL ? 'staff' : viewer))
  );

  return { data, pagination: buildPagination({ page, limit, total }) };
}

/** Admin: enable/disable an instructor's student-chat permission. */
export async function setInstructorChatPermission(instructorId, enabled, actor) {
  if (!mongoose.Types.ObjectId.isValid(instructorId)) {
    throw new AppError('Instructor not found', 404, 'INSTRUCTOR_NOT_FOUND');
  }
  const user = await User.findOne({ _id: instructorId, deletedAt: null })
    .populate('roleId', 'slug')
    .lean();
  if (!user || user.roleId?.slug !== ROLE_SLUGS.INSTRUCTOR) {
    throw new AppError('Instructor not found', 404, 'INSTRUCTOR_NOT_FOUND');
  }

  await User.updateOne({ _id: user._id }, { $set: { chatEnabled: Boolean(enabled) } });

  // Audit trail via notification to the instructor.
  notifyUser({
    recipientId: user._id,
    recipientRole: 'instructor',
    title: enabled ? 'Student chat enabled' : 'Student chat disabled',
    message: enabled
      ? 'Students can now message you directly from your courses.'
      : 'Students will now reach the SkillBee Support team for your courses.',
    type: 'chat_permission',
    category: 'chat',
    data: { chatEnabled: Boolean(enabled) },
    createdBy: actor?._id || null,
    eventKey: `chatperm:${user._id.toString()}:${enabled ? 'on' : 'off'}:${Date.now()}`,
    channels: { inApp: true, push: false },
  }).catch(() => {});

  return { id: user._id.toString(), chatEnabled: Boolean(enabled) };
}
