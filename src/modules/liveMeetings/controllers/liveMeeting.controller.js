import { asyncHandler } from '../../../utils/asyncHandler.js';
import { AppError } from '../../../utils/AppError.js';
import { env } from '../../../config/env.js';
import * as liveMeetingService from '../services/liveMeeting.service.js';
import * as recordingService from '../services/recording.service.js';
import crypto from 'crypto';

// ---------------- Student ----------------

export const getMyLiveSession = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.getStudentLiveSession(req, req.params.lessonId);
  res.json({ success: true, data });
});

// ---------------- Admin ----------------

export const getAdminSession = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.getAdminLiveSession(req, req.params.lessonId);
  res.json({ success: true, data });
});

export const startSession = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.startMeeting(req, req.params.lessonId);
  res.json({ success: true, data });
});

export const cancelSession = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.cancelMeeting(req, req.params.lessonId);
  res.json({ success: true, data });
});

export const createSessionNow = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.createMeetingNow(req, req.params.lessonId);
  res.status(201).json({ success: true, data });
});

export const listCourseSessions = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.listCourseLiveMeetings(req, req.params.courseId);
  res.json({ success: true, data: { meetings: data } });
});

export const listAttendance = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.listLessonAttendance(req, req.params.lessonId);
  res.json({ success: true, data: { attendance: data } });
});

export const syncAttendance = asyncHandler(async (req, res) => {
  const data = await recordingService.syncAttendanceFromZoom(req.params.lessonId);
  res.json({ success: true, data });
});

export const listRecordings = asyncHandler(async (req, res) => {
  const data = await recordingService.listRecordings(req, {
    courseId: req.query.courseId,
    lessonId: req.query.lessonId,
  });
  res.json({ success: true, data: { recordings: data } });
});

export const getRecordingPlayback = asyncHandler(async (req, res) => {
  const data = await recordingService.getRecordingPlayback(req, req.params.recordingId);
  res.json({ success: true, data });
});

export const zoomStatus = asyncHandler(async (_req, res) => {
  const { getZoomStatus } = await import('../services/zoom.service.js');
  res.json({ success: true, data: getZoomStatus() });
});

// ---------------- Zoom webhook (public, signature-verified) ----------------

function verifyZoomSignature(rawBody, timestamp, signature) {
  if (!env.ZOOM_WEBHOOK_SECRET_TOKEN) return false;
  if (!timestamp || !signature) return false;
  // Reject stale timestamps (>5 min) to prevent replay
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const message = `v0:${timestamp}:${rawBody}`;
  const expected =
    'v0=' + crypto.createHmac('sha256', env.ZOOM_WEBHOOK_SECRET_TOKEN).update(message).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const zoomWebhook = asyncHandler(async (req, res) => {
  const rawBody = req.rawBody || (Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body));
  const timestamp = req.headers['x-zm-request-timestamp'];
  const signature = req.headers['x-zm-signature'];

  if (!verifyZoomSignature(rawBody, timestamp, signature)) {
    throw new AppError('Invalid webhook signature', 401, 'INVALID_SIGNATURE');
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw new AppError('Invalid webhook payload', 400, 'INVALID_PAYLOAD');
  }

  // Zoom endpoint validation handshake
  if (event.event === 'endpoint.url_validation') {
    const { plainToken } = event.payload || {};
    const encryptedToken = crypto
      .createHmac('sha256', env.ZOOM_WEBHOOK_SECRET_TOKEN)
      .update(String(plainToken))
      .digest('hex');
    return res.json({ plainToken, encryptedToken });
  }

  const result = await recordingService.handleZoomEvent(event);
  res.json({ success: true, data: result });
});
