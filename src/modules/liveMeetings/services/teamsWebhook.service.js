import { env } from '../../../config/env.js';
import { CourseLesson } from '../../../models/CourseLesson.js';
import { TeamsGraphSubscription } from '../../../models/TeamsGraphSubscription.js';
import { createRecordingSubscription, isTeamsConfigured, renewSubscription } from './teams.service.js';
import { syncRecordingForLesson } from './recording.service.js';

// Recording subscriptions longer than 1 hour require a lifecycle URL.
// Keep the lifetime under 1 hour and renew from the existing scheduler.
const RENEW_WITHIN_MS = 15 * 60 * 1000;

function expirationIso(minutes = 55) {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

function meetingIdFromNotification(note) {
  if (note?.resourceData?.meetingId) return String(note.resourceData.meetingId);
  const resource = String(note?.resource || '');
  const quoted = resource.match(/onlineMeetings\('([^']+)'\)/i);
  if (quoted?.[1]) return decodeURIComponent(quoted[1]);
  const plain = resource.match(/onlineMeetings\/([^/?]+)/i);
  return plain?.[1] ? decodeURIComponent(plain[1]) : null;
}

export async function ensureTeamsRecordingSubscription() {
  if (!env.TEAMS_WEBHOOK_ENABLED || !isTeamsConfigured()) return { skipped: true };
  if (!env.TEAMS_WEBHOOK_PUBLIC_URL || !env.TEAMS_WEBHOOK_CLIENT_STATE) {
    return { skipped: 'webhook_not_configured' };
  }

  const existing = await TeamsGraphSubscription.findOne({ status: 'active' }).sort({ expirationDateTime: -1 });
  if (existing && existing.expirationDateTime.getTime() - Date.now() > RENEW_WITHIN_MS) {
    return { subscriptionId: existing.subscriptionId, reused: true };
  }

  const created = await createRecordingSubscription({
    notificationUrl: env.TEAMS_WEBHOOK_PUBLIC_URL,
    clientState: env.TEAMS_WEBHOOK_CLIENT_STATE,
    expirationDateTime: expirationIso(),
  });

  await TeamsGraphSubscription.findOneAndUpdate(
    { subscriptionId: created.id },
    {
      $set: {
        subscriptionId: created.id,
        resource: created.resource,
        expirationDateTime: new Date(created.expirationDateTime),
        clientState: env.TEAMS_WEBHOOK_CLIENT_STATE,
        status: 'active',
        lastError: null,
      },
    },
    { upsert: true }
  );
  return { subscriptionId: created.id, reused: false };
}

export async function renewTeamsSubscriptionsIfNeeded() {
  if (!env.TEAMS_WEBHOOK_ENABLED || !isTeamsConfigured()) return;
  const due = await TeamsGraphSubscription.find({
    status: 'active',
    expirationDateTime: { $lte: new Date(Date.now() + RENEW_WITHIN_MS) },
  });
  if (!due.length) {
    await ensureTeamsRecordingSubscription().catch((err) => {
      console.warn('[teams-webhook] subscription ensure failed', err.message);
    });
    return;
  }
  for (const row of due) {
    try {
      const renewed = await renewSubscription(row.subscriptionId, expirationIso());
      row.expirationDateTime = new Date(renewed.expirationDateTime || expirationIso());
      await row.save();
    } catch (err) {
      row.status = 'failed';
      row.lastError = String(err.message || err).slice(0, 500);
      await row.save();
      await ensureTeamsRecordingSubscription().catch(() => {});
    }
  }
}

export async function handleTeamsNotifications(payload) {
  const notifications = Array.isArray(payload?.value) ? payload.value : [];
  let handled = 0;
  for (const note of notifications) {
    if (env.TEAMS_WEBHOOK_CLIENT_STATE && note.clientState !== env.TEAMS_WEBHOOK_CLIENT_STATE) {
      continue;
    }
    const meetingId = meetingIdFromNotification(note);
    if (!meetingId) continue;
    const lesson = await CourseLesson.findOne({
      'content.liveSession.meetingId': String(meetingId),
      deletedAt: null,
      type: 'live',
    });
    if (!lesson) continue;
    await syncRecordingForLesson(lesson).catch((err) => {
      console.warn('[teams-webhook] recording sync failed', lesson._id, err.message);
    });
    handled++;
  }
  return { handled };
}
