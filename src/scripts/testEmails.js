/**
 * One-off email transport test — sends every default template plus the
 * admin broadcast (text + HTML) to TEST_EMAIL via the real pipeline
 * (enqueueEmail -> processEmailJob -> sendSmtpMail -> Graph/SMTP).
 *
 * Usage:  node src/scripts/testEmails.js
 * Env:    TEST_EMAIL (default blackossoftwaresolution@gmail.com)
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { User } from '../models/User.js';
import { EmailLog } from '../models/EmailLog.js';
import { ensureDefaultTemplates } from '../modules/email/services/emailTemplate.service.js';
import { enqueueEmail, processEmailJob } from '../modules/email/services/emailQueue.service.js';
import { sendBroadcast } from '../modules/newsletter/services/newsletter.service.js';

const TO = process.env.TEST_EMAIL || 'blackossoftwaresolution@gmail.com';

const VARS = {
  studentName: 'Test Student',
  email: TO,
  courseName: 'Full-Stack Web Development',
  orderId: 'ORD-TEST-001',
  amount: '₹1,999',
  currency: 'INR',
  certificateNumber: 'CERT-TEST-0001',
  resetLink: 'http://localhost:3000/reset-password?token=test-token',
  message: 'This is a test message from the SkillBee email pipeline.',
  messageHtml:
    '<p>This is a <strong>test HTML</strong> broadcast body with a <a href="https://skillbee.example">link</a>.</p><ul><li>Bullet one</li><li>Bullet two</li></ul>',
  title: 'SkillBee Test Announcement',
  score: '85%',
  assignmentTitle: 'Build a REST API',
  quizTitle: 'JavaScript Fundamentals',
  ticketNumber: 'TKT-TEST-001',
  enquiryNumber: 'ENQ-TEST-001',
  previousStatus: 'pending',
  newStatus: 'approved',
  applicationNumber: 'APP-TEST-001',
};

const SLUGS = [
  'welcome',
  'course_enrollment',
  'payment_successful',
  'payment_failed',
  'assignment_submitted',
  'assignment_evaluated',
  'quiz_result',
  'certificate_generated',
  'course_announcement',
  'password_reset',
  'custom_admin',
  'support_ticket_created',
  'support_ticket_reply',
  'support_ticket_status',
  'contact_enquiry_received',
  'instructor_application_status',
  'admin_broadcast',
  'contact_enquiry_reply',
];

async function sendOne(slug) {
  const res = await enqueueEmail({
    to: TO,
    templateSlug: slug,
    eventType: `test.${slug}`,
    eventKey: `test.emails:${slug}:${Date.now()}`,
    variables: VARS,
  });
  if (!res.queued) return { slug, ok: false, reason: res.reason || 'not_queued' };
  try {
    // Process inline so we don't depend on a running worker; BullMQ duplicate
    // guard (status SENT) prevents double-send if a worker also picks it up.
    await processEmailJob({ emailLogId: res.emailLogId });
  } catch {
    // processEmailJob rethrows for BullMQ retry — the EmailLog holds the error.
  }
  const log = await EmailLog.findById(res.emailLogId).select('status lastError').lean();
  return { slug, ok: log?.status === 'sent', status: log?.status, error: log?.lastError };
}

async function main() {
  await connectDatabase();
  await ensureDefaultTemplates();
  console.log(`\n=== Sending ${SLUGS.length} template tests to ${TO} ===\n`);

  const results = [];
  for (const slug of SLUGS) {
    // eslint-disable-next-line no-await-in-loop
    const r = await sendOne(slug);
    results.push(r);
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${slug.padEnd(32)} ${r.status || ''} ${r.error || r.reason || ''}`);
  }

  // Broadcast path — only if the test user exists in DB.
  const user = await User.findOne({ email: TO.toLowerCase() }).select('_id').lean();
  if (user) {
    try {
      const b1 = await sendBroadcast({
        title: 'Broadcast Test — Plain Text',
        message: 'Hello! This is a plain-text broadcast test from the admin Send mail dialog.',
        audience: 'users',
        userIds: [user._id.toString()],
      });
      console.log(`PASS  broadcast:text               queued=${b1.queued}/${b1.total}`);
      results.push({ slug: 'broadcast:text', ok: true });
    } catch (err) {
      console.log(`FAIL  broadcast:text               ${err.message}`);
      results.push({ slug: 'broadcast:text', ok: false, error: err.message });
    }
    try {
      const b2 = await sendBroadcast({
        title: 'Broadcast Test — HTML Body',
        htmlBody: '<h2>HTML Broadcast</h2><p>This tests the <strong>admin_broadcast</strong> template with sanitized HTML.</p><script>alert(1)</script>',
        audience: 'users',
        userIds: [user._id.toString()],
      });
      console.log(`PASS  broadcast:html               queued=${b2.queued}/${b2.total}`);
      results.push({ slug: 'broadcast:html', ok: true });
    } catch (err) {
      console.log(`FAIL  broadcast:html               ${err.message}`);
      results.push({ slug: 'broadcast:html', ok: false, error: err.message });
    }
  } else {
    console.log(`SKIP  broadcast — ${TO} not found in users collection`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== Done: ${results.length - failed.length}/${results.length} passed ===\n`);
  await disconnectDatabase();
  process.exit(failed.length ? 1 : 0);
}

main().catch(async (err) => {
  console.error('FATAL', err);
  try {
    await disconnectDatabase();
  } catch {}
  process.exit(1);
});
