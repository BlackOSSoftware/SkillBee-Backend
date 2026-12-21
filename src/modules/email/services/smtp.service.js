import { env } from '../../../config/env.js';
import { getMailTransporter, getSmtpStatus } from '../../../config/smtp.js';
import { isGraphMailConfigured, sendGraphMail } from './graphMail.service.js';

/**
 * Send one email. Transport priority:
 *   1. Microsoft Graph (MICROSOFT_* envs) — preferred for M365 mailboxes.
 *   2. SMTP (SMTP_* envs) — fallback / other providers.
 * Never logs passwords or tokens.
 */
export async function sendSmtpMail({ to, cc, subject, html, text, attachments }) {
  if (!env.EMAIL_ENABLED) {
    return { sent: false, skipped: true, reason: 'email_disabled' };
  }

  if (isGraphMailConfigured()) {
    try {
      const result = await sendGraphMail({ to, cc, subject, html, text, attachments });
      if (result.sent) {
        return { sent: true, skipped: false, provider: 'microsoft_graph', messageId: result.messageId };
      }
      return result;
    } catch (err) {
      // Do NOT silently fall back to SMTP on Graph auth/send failures —
      // that would mask misconfiguration. Surface the error for retry/logging.
      throw err;
    }
  }

  const transporter = getMailTransporter();
  if (!transporter) {
    return { sent: false, skipped: true, reason: 'smtp_unconfigured', status: getSmtpStatus() };
  }

  const fromName = env.EMAIL_FROM_NAME || env.SMTP_FROM_NAME || 'SkillBee';
  const fromEmail = env.SMTP_FROM_EMAIL;
  const info = await transporter.sendMail({
    from: `"${fromName}" <${fromEmail}>`,
    to,
    cc: cc || undefined,
    subject,
    html,
    text,
    attachments: attachments?.length
      ? attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType }))
      : undefined,
  });

  return {
    sent: true,
    skipped: false,
    provider: 'smtp',
    messageId: info.messageId || null,
  };
}
