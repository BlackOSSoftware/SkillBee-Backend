import sanitizeHtml from 'sanitize-html';
import { EmailTemplate } from '../../../models/EmailTemplate.js';
import { AppError } from '../../../utils/AppError.js';
import { slugify } from '../../../utils/slugify.js';
import { DEFAULT_TEMPLATES, EMAIL_DESIGN_VERSION } from './defaultTemplates.js';

export const ALLOWED_TEMPLATE_VARS = Object.freeze([
  'studentName',
  'email',
  'courseName',
  'orderId',
  'amount',
  'currency',
  'certificateNumber',
  'resetLink',
  'message',
  'messageHtml',
  'title',
  'score',
  'assignmentTitle',
  'quizTitle',
  'ticketNumber',
  'enquiryNumber',
  'previousStatus',
  'newStatus',
  'applicationNumber',
  'otp',
  'actionUrl',
  'classTime',
]);

/** Variables inserted raw (already sanitized by the caller) — never escaped. */
const RAW_TEMPLATE_VARS = new Set(['messageHtml']);

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderTemplate(template, variables = {}) {
  const allowed = new Set(template.variables?.length ? template.variables : ALLOWED_TEMPLATE_VARS);
  const safe = {};
  for (const [k, v] of Object.entries(variables || {})) {
    if (!allowed.has(k) && !ALLOWED_TEMPLATE_VARS.includes(k)) continue;
    safe[k] = RAW_TEMPLATE_VARS.has(k) ? String(v ?? '') : escapeHtml(v);
  }

  const replace = (body) =>
    String(body || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
      if (!ALLOWED_TEMPLATE_VARS.includes(key) && !allowed.has(key)) return '';
      return safe[key] != null ? safe[key] : '';
    });

  return {
    subject: replace(template.subject).slice(0, 200),
    html: replace(template.htmlBody),
    text: replace(template.textBody),
  };
}

let ensurePromise = null;

export function ensureDefaultTemplates() {
  if (!ensurePromise) {
    ensurePromise = ensureDefaultTemplatesInner().catch((err) => {
      ensurePromise = null; // allow retry on next call
      throw err;
    });
  }
  return ensurePromise;
}

async function ensureDefaultTemplatesInner() {
  // One read, then only write what is actually missing or outdated —
  // previously this ran ~34 sequential writes on every cold start (~50s).
  const existing = await EmailTemplate.find(
    { slug: { $in: DEFAULT_TEMPLATES.map((t) => t.slug) } },
    { slug: 1, isSystem: 1, designVersion: 1 }
  ).lean();
  const bySlug = new Map(existing.map((d) => [d.slug, d]));

  const ops = [];
  for (const t of DEFAULT_TEMPLATES) {
    const cur = bySlug.get(t.slug);
    if (!cur) {
      ops.push({
        updateOne: {
          filter: { slug: t.slug },
          update: {
            $setOnInsert: { ...t, isSystem: true, isActive: true },
          },
          upsert: true,
        },
      });
      continue;
    }
    const outdated =
      cur.isSystem === true &&
      (cur.designVersion == null || cur.designVersion < EMAIL_DESIGN_VERSION);
    if (outdated) {
      ops.push({
        updateOne: {
          filter: { slug: t.slug, isSystem: true },
          update: {
            $set: {
              name: t.name,
              subject: t.subject,
              htmlBody: t.htmlBody,
              textBody: t.textBody,
              variables: t.variables,
              designVersion: EMAIL_DESIGN_VERSION,
            },
          },
        },
      });
    }
  }
  if (ops.length > 0) {
    try {
      await EmailTemplate.bulkWrite(ops, { ordered: false });
    } catch (err) {
      // Duplicate-key races on upsert are safe to ignore.
      if (err?.code !== 11000) throw err;
    }
  }
}

export async function listTemplates() {
  await ensureDefaultTemplates();
  const rows = await EmailTemplate.find().sort({ name: 1 }).lean();
  return rows.map((r) => EmailTemplate.hydrate(r).toSafeObject());
}

export async function getTemplate(id) {
  await ensureDefaultTemplates();
  let doc = null;
  if (/^[a-f\d]{24}$/i.test(id)) doc = await EmailTemplate.findById(id);
  if (!doc) doc = await EmailTemplate.findOne({ slug: id });
  if (!doc) throw new AppError('Email template not found', 404, 'TEMPLATE_NOT_FOUND');
  return doc;
}

export async function createTemplate(input) {
  const slug = slugify(input.slug || input.name).replace(/_/g, '-');
  if (!slug) throw new AppError('Invalid slug', 400, 'INVALID_SLUG');
  const variables = (input.variables || []).filter((v) => ALLOWED_TEMPLATE_VARS.includes(v));
  try {
    const doc = await EmailTemplate.create({
      name: sanitizeHtml(input.name, { allowedTags: [], allowedAttributes: {} }).slice(0, 120),
      slug,
      subject: String(input.subject).slice(0, 200),
      htmlBody: String(input.htmlBody).slice(0, 50000),
      textBody: String(input.textBody).slice(0, 20000),
      variables,
      isActive: input.isActive !== false,
      isSystem: false,
    });
    return doc.toSafeObject();
  } catch (err) {
    if (err?.code === 11000) throw new AppError('Template slug exists', 409, 'DUPLICATE_SLUG');
    throw err;
  }
}

export async function updateTemplate(id, input) {
  const doc = await getTemplate(id);
  if (input.name !== undefined) {
    doc.name = sanitizeHtml(input.name, { allowedTags: [], allowedAttributes: {} }).slice(0, 120);
  }
  if (input.subject !== undefined) doc.subject = String(input.subject).slice(0, 200);
  if (input.htmlBody !== undefined) doc.htmlBody = String(input.htmlBody).slice(0, 50000);
  if (input.textBody !== undefined) doc.textBody = String(input.textBody).slice(0, 20000);
  if (input.variables !== undefined) {
    doc.variables = input.variables.filter((v) => ALLOWED_TEMPLATE_VARS.includes(v));
  }
  await doc.save();
  return doc.toSafeObject();
}

export async function setTemplateStatus(id, isActive) {
  const doc = await getTemplate(id);
  doc.isActive = Boolean(isActive);
  await doc.save();
  return doc.toSafeObject();
}

export async function getActiveTemplateBySlug(slug) {
  await ensureDefaultTemplates();
  return EmailTemplate.findOne({ slug, isActive: true });
}
