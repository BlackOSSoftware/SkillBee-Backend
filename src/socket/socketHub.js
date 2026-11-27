/**
 * Tiny pub/sub hub around the Socket.IO server instance.
 * The chat service emits through here so REST and socket paths share one
 * delivery mechanism. Safe to call before init (no-ops).
 */

let io = null;

export function setSocketIO(instance) {
  io = instance;
}

export function getSocketIO() {
  return io;
}

export function emitToConversation(conversationId, event, payload) {
  if (!io || !conversationId) return;
  io.to(`conv:${conversationId}`).emit(event, payload);
}

export function emitToUser(userId, event, payload) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit(event, payload);
}

export function emitToRole(roleSlug, event, payload) {
  if (!io || !roleSlug) return;
  io.to(`role:${roleSlug}`).emit(event, payload);
}

export function emitToStaff(event, payload) {
  if (!io) return;
  io.to('staff:chats').emit(event, payload);
}
