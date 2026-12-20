import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { ROLE_SLUGS } from '../config/security.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { setSocketIO } from './socketHub.js';
import * as chatService from '../modules/chat/services/chat.service.js';

/** Same origin allow-list as the Express CORS config in app.js. */
const SOCKET_ORIGINS = [
  ...new Set([
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
    'https://skill-nee-learner.vercel.app',
    'https://skillbee-controller.vercel.app',
    ...(env.CLIENT_ORIGINS || []),
  ]),
];

function isAllowedOrigin(origin) {
  // Non-browser clients (Flutter mobile) send no Origin header.
  if (!origin) return true;
  if (SOCKET_ORIGINS.includes(origin)) return true;
  // Dev only: Flutter web runs on an arbitrary localhost port.
  return env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

const STAFF_ROLES = new Set([ROLE_SLUGS.ADMIN, ROLE_SLUGS.SUPER_ADMIN]);
const CHAT_ROLES = new Set([ROLE_SLUGS.STUDENT, ROLE_SLUGS.INSTRUCTOR, ROLE_SLUGS.ADMIN, ROLE_SLUGS.SUPER_ADMIN]);

/** Simple per-socket sliding-window rate limit for chat sends. */
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_MESSAGES = 30;

function createRateLimiter() {
  const hits = [];
  return {
    allow() {
      const now = Date.now();
      while (hits.length && now - hits[0] > RATE_WINDOW_MS) hits.shift();
      if (hits.length >= RATE_MAX_MESSAGES) return false;
      hits.push(now);
      return true;
    },
  };
}

async function authenticateSocket(socket, next) {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '') ||
      parseCookie(socket.handshake.headers?.cookie)?.accessToken;

    if (!token) return next(new Error('Authentication required'));

    const decoded = verifyAccessToken(token);
    const user = await User.findOne(User.notDeletedFilter({ _id: decoded.sub })).populate('roleId');
    if (!user || !user.isActiveAccount() || !user.roleId?.isActive) {
      return next(new Error('Invalid or inactive user'));
    }
    if (!CHAT_ROLES.has(user.roleId.slug)) {
      return next(new Error('Chat is not available for this role'));
    }

    socket.user = user;
    next();
  } catch {
    next(new Error('Authentication failed'));
  }
}

function parseCookie(header) {
  if (!header) return {};
  return Object.fromEntries(
    header.split(';').map((part) => {
      const idx = part.indexOf('=');
      if (idx === -1) return [part.trim(), ''];
      return [part.slice(0, idx).trim(), decodeURIComponent(part.slice(idx + 1).trim())];
    })
  );
}

export function initSocketIO(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
      credentials: true,
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
  });

  setSocketIO(io);

  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const user = socket.user;
    const uid = user._id.toString();
    const slug = user.roleId.slug;

    socket.join(`user:${uid}`);
    socket.join(`role:${slug}`);
    if (STAFF_ROLES.has(slug)) socket.join('staff:chats');

    const limiter = createRateLimiter();

    socket.on('chat:join', async (payload, ack) => {
      try {
        const conversationId = payload?.conversationId;
        const result = await chatService.getConversationPayload(user, conversationId);
        socket.join(`conv:${conversationId}`);
        ack?.({ ok: true, conversation: result });
      } catch (err) {
        ack?.({ ok: false, error: { code: err?.code || 'CHAT_ERROR', message: err?.message || 'Chat error' } });
      }
    });

    socket.on('chat:leave', (payload) => {
      if (payload?.conversationId) socket.leave(`conv:${payload.conversationId}`);
    });

    socket.on('chat:send', async (payload, ack) => {
      try {
        if (!limiter.allow()) {
          return ack?.({
            ok: false,
            error: { code: 'RATE_LIMITED', message: 'Too many messages. Slow down.' },
          });
        }
        const result = await chatService.sendMessage(user, payload?.conversationId, {
          content: payload?.content,
          clientMessageId: payload?.clientMessageId,
        });
        ack?.({ ok: true, message: result.message, conversation: result.conversation, duplicate: result.duplicate });
      } catch (err) {
        ack?.({
          ok: false,
          error: { code: err?.code || 'CHAT_ERROR', message: err?.message || 'Chat error' },
        });
      }
    });

    socket.on('chat:typing', async (payload) => {
      try {
        const conversationId = payload?.conversationId;
        if (!conversationId || typeof payload?.isTyping !== 'boolean') return;
        await chatService.assertChatParticipant(user, conversationId);
        const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
        // socket.to() excludes the sender — peers only.
        socket.to(`conv:${conversationId}`).emit('chat:typing', {
          conversationId,
          userId: uid,
          userName: name,
          role: slug,
          isTyping: payload.isTyping,
        });
      } catch {
        // Typing is best-effort — never surface errors to the client.
      }
    });

    socket.on('chat:read', async (payload, ack) => {
      try {
        const result = await chatService.markConversationRead(user, payload?.conversationId);
        ack?.({ ok: true, conversation: result.conversation });
      } catch (err) {
        ack?.({ ok: false, error: { code: err?.code || 'CHAT_ERROR', message: err?.message || 'Chat error' } });
      }
    });

    socket.on('disconnect', () => {
      // Rooms are cleaned up automatically by socket.io.
    });
  });

  return io;
}
