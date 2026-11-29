import { ROLE_SLUGS, SUPPORT_STATUS } from '../../../config/security.js';
import { ContactEnquiry } from '../../../models/ContactEnquiry.js';
import { LiveCourseApplication } from '../../../models/LiveCourseApplication.js';
import { Role } from '../../../models/Role.js';
import { User } from '../../../models/User.js';
import { notifyUser } from '../../notifications/services/notification.service.js';

const DEFAULT_INTERVAL_MS = 60 * 1000;
const BATCH_LIMIT = 100;

async function loadAdminRecipients() {
  const roles = await Role.find({
    slug: { $in: [ROLE_SLUGS.SUPER_ADMIN, ROLE_SLUGS.ADMIN] },
    isActive: true,
  })
    .select('_id')
    .lean();
  return roles.length
    ? User.find({
        roleId: { $in: roles.map((r) => r._id) },
        status: 'active',
        deletedAt: null,
      })
        .select('_id')
        .lean()
    : [];
}

/**
 * Notify super admins + admins about enquiry follow-ups whose time has come.
 * Idempotent: eventKey is derived from enquiry + scheduled time, and
 * followUpNotifiedAt is only set after the notification pass completes.
 */
export async function processDueEnquiryFollowUps({ now = new Date(), limit = BATCH_LIMIT } = {}) {
  const due = await ContactEnquiry.find({
    deletedAt: null,
    followUpAt: { $ne: null, $lte: now },
    followUpNotifiedAt: null,
    status: { $ne: SUPPORT_STATUS.CLOSED },
  })
    .sort({ followUpAt: 1 })
    .limit(limit)
    .lean();

  if (!due.length) return { processed: 0, recipients: 0 };

  const recipients = await loadAdminRecipients();

  if (!recipients.length) {
    // No admin accounts yet — leave followUpNotifiedAt unset so it retries later.
    return { processed: 0, recipients: 0, pending: due.length };
  }

  let processed = 0;
  for (const enquiry of due) {
    const when = enquiry.followUpAt.toISOString();
    const baseKey = `enquiry-followup:${enquiry._id}:${when}`;
    const noteSuffix = enquiry.followUpNote ? ` Note: ${enquiry.followUpNote}` : '';
    for (const recipient of recipients) {
      // eslint-disable-next-line no-await-in-loop
      await notifyUser({
        recipientId: recipient._id,
        recipientRole: 'admin',
        title: `Follow-up due — ${enquiry.referenceNumber}`,
        message: `Follow-up for enquiry ${enquiry.referenceNumber} (${enquiry.subject}) from ${enquiry.name} is due.${noteSuffix}`,
        type: 'enquiry_follow_up',
        category: 'enquiry',
        data: {
          enquiryId: enquiry._id.toString(),
          referenceNumber: enquiry.referenceNumber,
          path: '/enquiries',
        },
        eventKey: `${baseKey}:${recipient._id}`,
        channels: { inApp: true, push: false },
      }).catch(() => {});
    }
    // eslint-disable-next-line no-await-in-loop
    await ContactEnquiry.updateOne(
      { _id: enquiry._id, followUpNotifiedAt: null },
      { $set: { followUpNotifiedAt: now } }
    );
    processed += 1;
  }

  return { processed, recipients: recipients.length };
}

/**
 * Same reminder pass for course applications (live session + prerecorded).
 * Shares the admin recipient list and idempotency pattern.
 */
export async function processDueApplicationFollowUps({ now = new Date(), limit = BATCH_LIMIT } = {}) {
  const due = await LiveCourseApplication.find({
    deletedAt: null,
    followUpAt: { $ne: null, $lte: now },
    followUpNotifiedAt: null,
    status: { $ne: 'CONVERTED' },
  })
    .sort({ followUpAt: 1 })
    .limit(limit)
    .lean();

  if (!due.length) return { processed: 0, recipients: 0 };

  const recipients = await loadAdminRecipients();
  if (!recipients.length) {
    return { processed: 0, recipients: 0, pending: due.length };
  }

  let processed = 0;
  for (const app of due) {
    const when = app.followUpAt.toISOString();
    const baseKey = `application-followup:${app._id}:${when}`;
    const noteSuffix = app.followUpNote ? ` Note: ${app.followUpNote}` : '';
    const typeLabel = app.applicationType === 'PRERECORDED' ? 'Prerecorded' : 'Live session';
    for (const recipient of recipients) {
      // eslint-disable-next-line no-await-in-loop
      await notifyUser({
        recipientId: recipient._id,
        recipientRole: 'admin',
        title: `Follow-up due — ${app.applicationReference}`,
        message: `Follow-up for ${typeLabel} application ${app.applicationReference} (${app.name}) is due.${noteSuffix}`,
        type: 'enquiry_follow_up',
        category: 'enquiry',
        data: {
          applicationId: app._id.toString(),
          referenceNumber: app.applicationReference,
          path: '/enquiries',
        },
        eventKey: `${baseKey}:${recipient._id}`,
        channels: { inApp: true, push: false },
      }).catch(() => {});
    }
    // eslint-disable-next-line no-await-in-loop
    await LiveCourseApplication.updateOne(
      { _id: app._id, followUpNotifiedAt: null },
      { $set: { followUpNotifiedAt: now } }
    );
    processed += 1;
  }

  return { processed, recipients: recipients.length };
}

let timer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    await processDueEnquiryFollowUps();
    await processDueApplicationFollowUps();
  } catch (err) {
    console.warn('[enquiry-followup] tick failed:', err.message);
  } finally {
    running = false;
  }
}

/** Start the in-process follow-up scheduler (single API instance). */
export function startEnquiryFollowUpScheduler(intervalMs = DEFAULT_INTERVAL_MS) {
  if (timer) return timer;
  timer = setInterval(tick, intervalMs);
  timer.unref?.();
  // First pass shortly after boot so reminders survive restarts.
  const boot = setTimeout(tick, 10 * 1000);
  boot.unref?.();
  return timer;
}

export function stopEnquiryFollowUpScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}
