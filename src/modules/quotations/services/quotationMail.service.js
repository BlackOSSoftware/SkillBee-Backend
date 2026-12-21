import { EmailLog, EMAIL_LOG_STATUS } from '../../../models/EmailLog.js';
import { AppError } from '../../../utils/AppError.js';
import { brandedEmail, ctaButton, detailTable, p } from '../../email/services/emailLayout.js';
import { sendSmtpMail } from '../../email/services/smtp.service.js';
import { COMPANY, serializeQuotation } from './quotation.service.js';
import { pdfFileName, renderQuotationPdf } from './quotationPdf.service.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (n) =>
  `₹${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

export function defaultEmailContent(quotationDoc, kind) {
  const q = serializeQuotation(quotationDoc);
  const name = q.customer?.firstName || 'there';
  if (kind === 'invoice') {
    return {
      subject: `Invoice ${q.invoice?.invoiceLabel} from ${COMPANY.name} — ${q.title}`,
      message: `Hi ${name},\n\nPlease find attached invoice ${q.invoice?.invoiceLabel} (Ref: Price Quote ${q.quoteLabel}) for "${q.title}".\n\nInvoice total: ${money(q.total)}\nBalance due: ${money(q.invoice?.balanceDue)}\nDue date: ${fmtDate(q.invoice?.dueDate)}\n\nBank details for payment are included in the attached invoice. Feel free to reply to this email if you have any questions.`,
    };
  }
  return {
    subject: `Price Quote ${q.quoteLabel} from ${COMPANY.name} — ${q.title}`,
    message: `Hi ${name},\n\nThank you for your interest in SkillBee. Please find attached our price quote ${q.quoteLabel} for "${q.title}".\n\nTotal: ${money(q.total)}\nValid until: ${fmtDate(q.expirationDate)}\n\nLet us know if you have any questions or would like to proceed — simply reply to this email.`,
  };
}

/**
 * Emails the quote/invoice PDF. Throws when no transport is configured so the
 * admin is never told an email went out when it did not.
 */
export async function emailQuotationPdf({ quotationDoc, kind, to, cc, subject, message, viewUrl, actorId }) {
  const q = serializeQuotation(quotationDoc);
  const defaults = defaultEmailContent(quotationDoc, kind);
  const finalSubject = (subject || defaults.subject).slice(0, 200);
  const finalMessage = message || defaults.message;
  const pdf = await renderQuotationPdf(quotationDoc, kind);
  const fileName = pdfFileName(q, kind);

  const isInvoice = kind === 'invoice';
  const rows = isInvoice
    ? [
        ['Invoice', q.invoice?.invoiceLabel],
        ['Reference', `Price Quote ${q.quoteLabel}`],
        ['Due date', fmtDate(q.invoice?.dueDate)],
        ['Balance due', money(q.invoice?.balanceDue)],
      ]
    : [
        ['Quote', q.quoteLabel],
        ['Title', q.title],
        ['Valid until', fmtDate(q.expirationDate)],
        ['Total', money(q.total)],
      ];

  const bodyHtml =
    finalMessage
      .split(/\n{2,}/)
      .map((para) => p(esc(para).replace(/\n/g, '<br>')))
      .join('') +
    detailTable(rows.map(([label, value]) => ({ label, value: esc(value ?? '—') }))) +
    (viewUrl ? ctaButton({ label: isInvoice ? 'View invoice' : 'View quote', url: viewUrl }) : '') +
    p(`<span style="color:#5b6178;font-size:13px;">The ${isInvoice ? 'invoice' : 'quote'} PDF is attached to this email.</span>`);

  const html = brandedEmail({
    preheader: finalSubject,
    eyebrow: isInvoice ? 'Invoice' : 'Price Quote',
    heading: isInvoice ? `Invoice ${q.invoice?.invoiceLabel}` : `Price Quote ${q.quoteLabel}`,
    bodyHtml,
  });

  const log = await EmailLog.create({
    recipient: String(to).toLowerCase(),
    templateSlug: isInvoice ? 'quote_invoice' : 'price_quote',
    subject: finalSubject,
    eventType: isInvoice ? 'quotation.invoice_sent' : 'quotation.sent',
    status: EMAIL_LOG_STATUS.PROCESSING,
    attempts: 1,
    meta: { quotationId: q.id, kind, cc: cc || null, actorId: actorId ? String(actorId) : null, attachment: fileName },
  });

  try {
    const result = await sendSmtpMail({
      to,
      cc,
      subject: finalSubject,
      html,
      text: `${finalMessage}\n\n— ${COMPANY.name}`,
      attachments: [{ filename: fileName, content: pdf, contentType: 'application/pdf' }],
    });
    if (result.skipped) {
      log.status = EMAIL_LOG_STATUS.SIMULATED;
      log.lastError = String(result.reason || 'email_skipped');
      await log.save();
      throw new AppError(
        'Email delivery is not configured on the server, so nothing was sent. Download the PDF and send it manually, or configure email.',
        503,
        'EMAIL_NOT_CONFIGURED'
      );
    }
    log.status = EMAIL_LOG_STATUS.SENT;
    log.sentAt = new Date();
    log.providerMessageId = result.messageId || null;
    await log.save();
    return { sent: true, to, subject: finalSubject };
  } catch (err) {
    if (err instanceof AppError) throw err;
    log.status = EMAIL_LOG_STATUS.FAILED;
    log.lastError = String(err.message || err).slice(0, 1000);
    await log.save();
    throw new AppError(`Email could not be sent: ${String(err.message || err).slice(0, 200)}`, 502, 'EMAIL_SEND_FAILED');
  }
}
