import { createApp } from './app.js';
import { connectDatabase, withDbRetry } from './config/database.js';
import { env } from './config/env.js';
import { Permission } from './models/Permission.js';
import { Role } from './models/Role.js';

async function bootstrap() {
  await withDbRetry(() => connectDatabase(), { label: 'connect' });
  await withDbRetry(() => Permission.ensureDefaults(), { label: 'permission defaults' });
  await withDbRetry(() => Role.ensureDefaults(), { label: 'role defaults' });

  if (env.REDIS_ENABLED) {
    const { initRedis } = await import('./config/redis.js');
    const redisStatus = await initRedis();
    console.log(
      `[redis] enabled=${redisStatus.enabled} connected=${redisStatus.connected} status=${redisStatus.status || 'n/a'}`
    );
  } else {
    console.log('[redis] disabled (set REDIS_ENABLED=true to use cache)');
  }

  // Optional FCM / SMTP / email worker — never blocks boot
  try {
    const { getFirebaseMessaging, getFirebaseStatus } = await import('./config/firebase.js');
    if (env.FIREBASE_ENABLED) {
      await getFirebaseMessaging();
      console.log('[firebase]', JSON.stringify(getFirebaseStatus()));
    } else {
      console.log('[firebase] disabled');
    }
  } catch (err) {
    console.warn('[firebase] init skipped:', err.message);
  }
  try {
    const { getMailTransporter, getSmtpStatus } = await import('./config/smtp.js');
    if (env.EMAIL_ENABLED) {
      getMailTransporter();
      console.log('[smtp]', JSON.stringify({ ...getSmtpStatus(), error: undefined }));
    } else {
      console.log('[smtp] disabled');
    }
  } catch (err) {
    console.warn('[smtp] init skipped:', err.message);
  }
  try {
    const { startEmailWorker } = await import('./modules/email/services/emailQueue.service.js');
    await startEmailWorker();
  } catch (err) {
    console.warn('[email-worker] start skipped:', err.message);
  }
  try {
    const { startEnquiryFollowUpScheduler } = await import('./modules/contact/services/followUp.service.js');
    startEnquiryFollowUpScheduler();
    console.log('[enquiry-followup] scheduler started');
  } catch (err) {
    console.warn('[enquiry-followup] scheduler skipped:', err.message);
  }
  try {
    const { startLiveMeetingScheduler } = await import('./modules/liveMeetings/services/liveMeeting.service.js');
    startLiveMeetingScheduler();
  } catch (err) {
    console.warn('[live-meeting] scheduler skipped:', err.message);
  }

  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(`Skillbee API listening on port ${env.PORT}`);
    console.log(`Swagger docs: http://localhost:${env.PORT}${env.API_PREFIX}/docs`);
  });

  // Real-time chat (Socket.IO). Auth is per-socket via JWT; REST remains the
  // source of truth for history/pagination.
  try {
    const { initSocketIO } = await import('./socket/socketServer.js');
    initSocketIO(server);
    console.log('[socket] chat realtime enabled');
  } catch (err) {
    console.warn('[socket] init skipped:', err.message);
  }

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      const { disconnectDatabase } = await import('./config/database.js');
      const { disconnectRedis } = await import('./config/redis.js');
      try {
        const { stopEmailWorker } = await import('./modules/email/services/emailQueue.service.js');
        await stopEmailWorker();
      } catch {
        /* ignore */
      }
      await disconnectRedis();
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
