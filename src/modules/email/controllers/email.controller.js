import * as emailLogService from '../services/emailLog.service.js';
import * as emailTemplateService from '../services/emailTemplate.service.js';
import { enqueueEmail } from '../services/emailQueue.service.js';
import { getGraphMailStatus, isGraphMailConfigured } from '../services/graphMail.service.js';
import { getSmtpStatus } from '../../../config/smtp.js';
import { env } from '../../../config/env.js';

export async function listTemplates(req, res, next) {
  try {
    const data = await emailTemplateService.listTemplates();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function createTemplate(req, res, next) {
  try {
    const data = await emailTemplateService.createTemplate(req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getTemplate(req, res, next) {
  try {
    const doc = await emailTemplateService.getTemplate(req.params.id);
    res.json({ success: true, data: doc.toSafeObject() });
  } catch (err) {
    next(err);
  }
}

export async function updateTemplate(req, res, next) {
  try {
    const data = await emailTemplateService.updateTemplate(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function setTemplateStatus(req, res, next) {
  try {
    const data = await emailTemplateService.setTemplateStatus(
      req.params.id,
      req.body.isActive
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listLogs(req, res, next) {
  try {
    const result = await emailLogService.listEmailLogs(req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getLog(req, res, next) {
  try {
    const data = await emailLogService.getEmailLog(req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

/** Transport status (no secrets) for the admin email settings UI. */
export async function getEmailStatus(req, res, next) {
  try {
    res.json({
      success: true,
      data: {
        enabled: env.EMAIL_ENABLED,
        provider: isGraphMailConfigured() ? 'microsoft_graph' : 'smtp',
        graph: getGraphMailStatus(),
        smtp: getSmtpStatus(),
        fromName: env.EMAIL_FROM_NAME,
        sender: env.MICROSOFT_SENDER_EMAIL || env.SMTP_FROM_EMAIL || null,
      },
    });
  } catch (err) {
    next(err);
  }
}

/** Send a real branded test email (defaults to the admin's own address). */
export async function sendTestEmail(req, res, next) {
  try {
    const to = req.body?.to || req.user?.email;
    if (!to) {
      return res.status(400).json({ success: false, message: 'No recipient — pass "to" or sign in with an email.' });
    }
    const result = await enqueueEmail({
      to,
      templateSlug: 'custom_admin',
      eventType: 'email.test',
      eventKey: `email.test:${req.user?._id || 'admin'}:${Date.now()}`,
      variables: {
        studentName: 'SkillBee Admin',
        email: to,
        title: 'SkillBee email test',
        message:
          'This is a test email from your SkillBee LMS. If you can see this, Microsoft 365 email delivery is working correctly.',
      },
    });
    res.status(202).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

/** Send a direct custom or template-based email from the admin panel. */
export async function sendDirectEmail(req, res, next) {
  try {
    const { to, recipientName, subject, message, contextType = 'general', contextId } = req.body;
    const result = await enqueueEmail({
      to,
      templateSlug: 'custom_admin',
      eventType: `admin.direct_email.${contextType}`,
      eventKey: `admin.direct_email:${contextType}:${contextId || to}:${Date.now()}`,
      variables: {
        studentName: recipientName || 'there',
        email: to,
        title: subject,
        message,
      },
    });
    res.status(202).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
