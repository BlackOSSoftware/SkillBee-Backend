import { asyncHandler } from '../../../utils/asyncHandler.js';
import * as chatService from '../services/chat.service.js';

export const listMyChats = asyncHandler(async (req, res) => {
  const result = await chatService.listStudentChats(req.user);
  res.json({ success: true, data: result.data, general: result.general });
});

export const getGeneralChat = asyncHandler(async (req, res) => {
  const result = await chatService.getOrCreateGeneralConversation(req.user);
  res.json({ success: true, data: result });
});

export const getCourseChat = asyncHandler(async (req, res) => {
  const result = await chatService.getOrCreateCourseConversation(req.user, req.params.courseId);
  res.json({ success: true, data: result });
});

export const getConversation = asyncHandler(async (req, res) => {
  const result = await chatService.getConversationPayload(req.user, req.params.id);
  res.json({ success: true, data: result });
});

export const listMessages = asyncHandler(async (req, res) => {
  const result = await chatService.listMessages(req.user, req.params.id, {
    before: req.query.before,
    limit: req.query.limit,
  });
  res.json({ success: true, data: result.data, pagination: result.pagination });
});

export const sendMessage = asyncHandler(async (req, res) => {
  const result = await chatService.sendMessage(req.user, req.params.id, {
    content: req.body.content,
    clientMessageId: req.body.clientMessageId,
  });
  res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
});

export const markRead = asyncHandler(async (req, res) => {
  const result = await chatService.markConversationRead(req.user, req.params.id);
  res.json({ success: true, data: result });
});

export const listStaffChats = asyncHandler(async (req, res) => {
  const result = await chatService.listStaffConversations(req.user, req.query);
  res.json({
    success: true,
    data: result.data,
    pagination: result.pagination,
  });
});

export const setInstructorChatPermission = asyncHandler(async (req, res) => {
  const result = await chatService.setInstructorChatPermission(
    req.params.instructorId || req.params.id,
    req.body.chatEnabled,
    req.user
  );
  res.json({ success: true, data: result });
});
