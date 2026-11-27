import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { authorize, requireAdminAccess } from '../../../middleware/authorize.js';
import { validateRequest } from '../../../middleware/validate.js';
import { ROLE_SLUGS } from '../../../config/security.js';
import * as chatController from '../controllers/chat.controller.js';
import {
  conversationIdParam,
  courseIdParam,
  instructorIdParam,
  messagesQuery,
  sendMessageBody,
  staffChatsQuery,
  chatPermissionBody,
} from '../validators/chat.validator.js';

/**
 * Student chat surface — any authenticated student.
 * Course enrollment + conversation membership are enforced in the service.
 */
function mountStudentChat(app, apiPrefix) {
  const router = Router();
  router.use(authenticate, authorize(ROLE_SLUGS.STUDENT));

  router.get('/chats', chatController.listMyChats);
  router.get('/chats/general', chatController.getGeneralChat);
  router.get(
    '/courses/:courseId/chat',
    validateRequest({ params: courseIdParam }),
    chatController.getCourseChat
  );
  router.get(
    '/chats/:id',
    validateRequest({ params: conversationIdParam }),
    chatController.getConversation
  );
  router.get(
    '/chats/:id/messages',
    validateRequest({ params: conversationIdParam, query: messagesQuery }),
    chatController.listMessages
  );
  router.post(
    '/chats/:id/messages',
    validateRequest({ params: conversationIdParam, body: sendMessageBody }),
    chatController.sendMessage
  );
  router.post(
    '/chats/:id/read',
    validateRequest({ params: conversationIdParam }),
    chatController.markRead
  );

  app.use(`${apiPrefix}/student`, router);
}

/** Conversation router mounted at a /chats prefix (paths are relative). */
function chatCollectionRouter() {
  const router = Router();
  router.get('/', validateRequest({ query: staffChatsQuery }), chatController.listStaffChats);
  router.get('/:id', validateRequest({ params: conversationIdParam }), chatController.getConversation);
  router.get(
    '/:id/messages',
    validateRequest({ params: conversationIdParam, query: messagesQuery }),
    chatController.listMessages
  );
  router.post(
    '/:id/messages',
    validateRequest({ params: conversationIdParam, body: sendMessageBody }),
    chatController.sendMessage
  );
  router.post('/:id/read', validateRequest({ params: conversationIdParam }), chatController.markRead);
  return router;
}

/**
 * Admin + Super Admin chat management — full visibility, reply as Support.
 * Mounted at both /admin/chats and /super-admin/chats (same console app).
 */
function mountAdminChat(app, apiPrefix) {
  const guard = [authenticate, authorize(ROLE_SLUGS.ADMIN, ROLE_SLUGS.SUPER_ADMIN)];
  app.use(`${apiPrefix}/admin/chats`, ...guard, chatCollectionRouter());
  app.use(`${apiPrefix}/super-admin/chats`, ...guard, chatCollectionRouter());
}

/** Instructor chat — scoped to own course conversations in the service. */
function mountInstructorChat(app, apiPrefix) {
  app.use(
    `${apiPrefix}/instructor/chats`,
    authenticate,
    authorize(ROLE_SLUGS.INSTRUCTOR),
    chatCollectionRouter()
  );
}

/** Admin-only: instructor student-chat permission management. */
function mountChatAdmin(app, apiPrefix) {
  const router = Router();
  router.use(authenticate, requireAdminAccess());
  router.patch(
    '/instructors/:instructorId/chat-permission',
    validateRequest({ params: instructorIdParam, body: chatPermissionBody }),
    chatController.setInstructorChatPermission
  );
  app.use(`${apiPrefix}/admin/chat`, router);
}

export function mountChatRoutes(app, apiPrefix) {
  mountStudentChat(app, apiPrefix);
  mountAdminChat(app, apiPrefix);
  mountInstructorChat(app, apiPrefix);
  mountChatAdmin(app, apiPrefix);
}
