import { asyncHandler } from '../../../utils/asyncHandler.js';
import { AppError } from '../../../utils/AppError.js';
import * as liveMeetingService from '../services/liveMeeting.service.js';
import * as recordingService from '../services/recording.service.js';

export const getMyLiveSession = asyncHandler(async (req, res) => {
  const data = await liveMeetingService.getStudentLiveSession(req, req.params.lessonId);
  res.json({ success: true, data });
});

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
  res.json({ success: true, data });
});

export const syncAttendance = asyncHandler(async (req, res) => {
  const data = await recordingService.syncAttendanceForLesson(req.params.lessonId);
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

export const streamRecording = asyncHandler(async (req, res) => {
  await recordingService.streamRecording(req, res, req.params.recordingId);
});

export const uploadRecording = asyncHandler(async (req, res) => {
  const data = await recordingService.uploadManualRecording(req, req.params.lessonId, req.file);
  res.status(201).json({ success: true, data: { recording: data } });
});

export const teamsStatus = asyncHandler(async (_req, res) => {
  const { getTeamsStatus } = await import('../services/teams.service.js');
  res.json({ success: true, data: getTeamsStatus() });
});

export const teamsWebhook = asyncHandler(async (req, res) => {
  const validationToken = req.query?.validationToken;
  if (validationToken) {
    res.setHeader('Content-Type', 'text/plain');
    return res.status(200).send(String(validationToken));
  }

  const { handleTeamsNotifications } = await import('../services/teamsWebhook.service.js');
  const result = await handleTeamsNotifications(req.body || {});
  res.status(202).json({ success: true, data: result });
});

export function assertTeamsWebhookConfigured() {
  return true;
}

void AppError;
