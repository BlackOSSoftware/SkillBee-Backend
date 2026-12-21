import crypto from 'crypto';
import mongoose from 'mongoose';
import { Course } from '../../../models/Course.js';
import { AppError } from '../../../utils/AppError.js';
import {
  nextSequence,
  PAYMENT_TERMS,
  QUOTE_STATUS,
  Quotation,
  QuoteCustomer,
  QuoteTaxRate,
} from '../models.js';

export const COMPANY = Object.freeze({
  name: 'Skillbee Solution Services',
  addressLines: ['Indore, Madhya Pradesh 452009', 'India'],
  email: 'info@skillbee.co.in',
  phone: '+91 8103635949',
  companyId: '23ELBPS1885P2ZE',
});

export const DEFAULT_NOTES = `1. Charges for the Training of Courses not for other services like placement
2. We will provide Training material and Training will be instructor lead training.
3. At the end of training a certificate will be provided after passing of examination (more than 33% marks should be obtained for passing criteria)
4. All Training will be conducted in online mode though Microsoft Teams or Zoom Application.
5. Payment Details :-
GSTIN: 23ELBPS1885P2ZE
HDFC CURRENT A/C Name: SkillBee Solution
HDFC CURRENT A/C Number: 50200086516487
IFSC CODE: HDFC0001771
Account Type: Current`;

export const DEFAULT_TERMS = `1. Visit "https://www.companysconnects.com/copy-of-refund-policy" for Terms and Conditions
2. For any legal violations all proceedings will be processed at Indore High Court.`;

const DEFAULT_TAXES = [
  { name: 'IGST', rate: 18 },
  { name: 'CGST', rate: 9 },
  { name: 'TDS', rate: 10, isDeduction: true },
  { name: 'GST', rate: 12 },
  { name: 'Razorpay charge', rate: 2 },
  { name: 'SGST', rate: 9 },
];

/** Existing price quotes continue from #53 and invoices from #0000254 (next issued: #54 / #0000255). */
const QUOTE_SEQ_START = 53;
const INVOICE_SEQ_START = 254;
const MAX_TAXES_PER_LINE = 2;

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatQuoteNumber(n) {
  return `#${n}`;
}

export function formatInvoiceNumber(n) {
  return `#${String(n).padStart(7, '0')}`;
}

// ----------------------------------------------------------------- totals

export function computeTotals(items = [], discountPercent = 0) {
  const pct = Math.min(Math.max(Number(discountPercent) || 0, 0), 100);
  const breakdown = new Map();
  let subtotal = 0;
  let discount = 0;

  const lines = items.map((item) => {
    const lineTotal = round2(item.price * item.quantity);
    const lineDiscount = round2((lineTotal * pct) / 100);
    const taxable = lineTotal - lineDiscount;
    subtotal += lineTotal;
    discount += lineDiscount;

    for (const tax of item.taxes || []) {
      const amount = round2((taxable * tax.rate) / 100);
      const key = `${tax.name}|${tax.rate}|${tax.isDeduction ? 1 : 0}`;
      const entry = breakdown.get(key) || { name: tax.name, rate: tax.rate, isDeduction: !!tax.isDeduction, amount: 0 };
      entry.amount = round2(entry.amount + amount);
      breakdown.set(key, entry);
    }
    return { ...item, lineTotal };
  });

  const taxes = [...breakdown.values()];
  const taxTotal = round2(taxes.reduce((sum, t) => sum + (t.isDeduction ? -t.amount : t.amount), 0));
  subtotal = round2(subtotal);
  discount = round2(discount);
  const total = round2(subtotal - discount + taxTotal);
  return { lines, subtotal, discountPercent: pct, discount, taxes, taxTotal, total };
}

// ------------------------------------------------------------ serializers

export function effectiveStatus(q) {
  if (
    (q.status === QUOTE_STATUS.DRAFT || q.status === QUOTE_STATUS.SENT) &&
    q.expirationDate &&
    new Date(q.expirationDate) < startOfToday()
  ) {
    return 'expired';
  }
  return q.status;
}

export function serializeCustomer(c) {
  if (!c) return null;
  const o = typeof c.toObject === 'function' ? c.toObject() : c;
  return {
    id: String(o._id),
    firstName: o.firstName,
    lastName: o.lastName || '',
    fullName: [o.firstName, o.lastName].filter(Boolean).join(' '),
    email: o.email,
    phone: o.phone || { type: 'mobile', code: '+91', number: '' },
    company: o.company || '',
    address: o.address || {},
    labels: o.labels || [],
    assignee: o.assignee
      ? typeof o.assignee === 'object' && o.assignee.email
        ? {
            id: String(o.assignee._id),
            name: [o.assignee.firstName, o.assignee.lastName].filter(Boolean).join(' ') || o.assignee.email,
            email: o.assignee.email,
          }
        : { id: String(o.assignee) }
      : null,
    customFields: o.customFields || {},
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

export function serializeTax(t) {
  return {
    id: String(t._id),
    name: t.name,
    rate: t.rate,
    isDeduction: !!t.isDeduction,
    isActive: t.isActive !== false,
    sortOrder: t.sortOrder || 0,
  };
}

export function serializeQuotation(q) {
  const o = typeof q.toObject === 'function' ? q.toObject() : q;
  const totals = computeTotals(o.items || [], o.discountPercent);
  const invoice = o.invoice?.invoiceNumber
    ? {
        invoiceNumber: o.invoice.invoiceNumber,
        invoiceLabel: formatInvoiceNumber(o.invoice.invoiceNumber),
        issueDate: o.invoice.issueDate,
        dueDate: o.invoice.dueDate,
        amountPaid: round2(o.invoice.amountPaid || 0),
        balanceDue: round2(totals.total - (o.invoice.amountPaid || 0)),
        sentAt: o.invoice.sentAt || null,
      }
    : null;

  return {
    id: String(o._id),
    quoteNumber: o.quoteNumber,
    quoteLabel: formatQuoteNumber(o.quoteNumber),
    title: o.title,
    customer: o.customer && typeof o.customer === 'object' && o.customer.email ? serializeCustomer(o.customer) : null,
    customerId: o.customer?._id ? String(o.customer._id) : o.customer ? String(o.customer) : null,
    issueDate: o.issueDate || o.createdAt,
    expirationDate: o.expirationDate,
    paymentTerms: o.paymentTerms,
    paymentTermsLabel: PAYMENT_TERMS[o.paymentTerms]?.label || o.paymentTerms,
    items: totals.lines.map((l) => ({
      courseId: l.courseId ? String(l.courseId) : null,
      name: l.name,
      description: l.description || '',
      price: l.price,
      quantity: l.quantity,
      taxes: (l.taxes || []).map((t) => ({
        taxId: t.taxId ? String(t.taxId) : null,
        name: t.name,
        rate: t.rate,
        isDeduction: !!t.isDeduction,
      })),
      lineTotal: l.lineTotal,
    })),
    discountPercent: totals.discountPercent,
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxes: totals.taxes,
    taxTotal: totals.taxTotal,
    total: totals.total,
    notes: o.notes || '',
    terms: o.terms || '',
    status: effectiveStatus(o),
    storedStatus: o.status,
    hasShareLink: Boolean(o.shareToken),
    sentAt: o.sentAt,
    acceptedAt: o.acceptedAt,
    lastEmailedTo: o.lastEmailedTo || null,
    invoice,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

// ---------------------------------------------------------------- lookups

async function loadQuotation(id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Quotation not found', 404, 'NOT_FOUND');
  const q = await Quotation.findOne({ _id: id, deletedAt: null }).populate({
    path: 'customer',
    populate: { path: 'assignee', select: 'firstName lastName email' },
  });
  if (!q) throw new AppError('Quotation not found', 404, 'NOT_FOUND');
  return q;
}

export async function getQuotationDoc(id) {
  return loadQuotation(id);
}

export async function getQuotationByToken(token, kind = 'quote') {
  if (!token || typeof token !== 'string' || token.length < 20) {
    throw new AppError('Link not found', 404, 'NOT_FOUND');
  }
  const filter = kind === 'invoice' ? { 'invoice.shareToken': token } : { shareToken: token };
  const q = await Quotation.findOne({ ...filter, deletedAt: null }).populate('customer');
  if (!q) throw new AppError('Link not found', 404, 'NOT_FOUND');
  return q;
}

// ------------------------------------------------------------- tax rates

export async function ensureDefaultTaxes() {
  const count = await QuoteTaxRate.countDocuments();
  if (count > 0) return;
  await QuoteTaxRate.insertMany(DEFAULT_TAXES.map((t, i) => ({ ...t, sortOrder: i })));
}

export async function listTaxes({ includeInactive = true } = {}) {
  await ensureDefaultTaxes();
  const rows = await QuoteTaxRate.find(includeInactive ? {} : { isActive: true }).sort({ sortOrder: 1, createdAt: 1 });
  return rows.map(serializeTax);
}

export async function createTax(input) {
  const last = await QuoteTaxRate.findOne().sort({ sortOrder: -1 });
  const t = await QuoteTaxRate.create({ ...input, sortOrder: (last?.sortOrder ?? -1) + 1 });
  return serializeTax(t);
}

export async function updateTax(id, input) {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Tax not found', 404, 'NOT_FOUND');
  const t = await QuoteTaxRate.findByIdAndUpdate(id, input, { new: true, runValidators: true });
  if (!t) throw new AppError('Tax not found', 404, 'NOT_FOUND');
  return serializeTax(t);
}

export async function deleteTax(id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Tax not found', 404, 'NOT_FOUND');
  const t = await QuoteTaxRate.findByIdAndDelete(id);
  if (!t) throw new AppError('Tax not found', 404, 'NOT_FOUND');
  return { id };
}

// -------------------------------------------------------------- customers

export async function listCustomers({ search = '', limit = 20 } = {}) {
  const filter = { deletedAt: null };
  const term = String(search || '').trim();
  if (term) {
    const rx = new RegExp(escapeRegex(term), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }, { company: rx }, { 'phone.number': rx }];
  }
  const rows = await QuoteCustomer.find(filter)
    .sort({ updatedAt: -1 })
    .limit(Math.min(Number(limit) || 20, 50))
    .populate('assignee', 'firstName lastName email');
  return rows.map(serializeCustomer);
}

export async function createCustomer(input) {
  const c = await QuoteCustomer.create(input);
  await c.populate('assignee', 'firstName lastName email');
  return serializeCustomer(c);
}

export async function updateCustomer(id, input) {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Customer not found', 404, 'NOT_FOUND');
  const c = await QuoteCustomer.findOneAndUpdate({ _id: id, deletedAt: null }, input, {
    new: true,
    runValidators: true,
  }).populate('assignee', 'firstName lastName email');
  if (!c) throw new AppError('Customer not found', 404, 'NOT_FOUND');
  return serializeCustomer(c);
}

// ------------------------------------------------------------- quotations

async function normalizeItems(items = []) {
  const taxIds = [...new Set(items.flatMap((i) => i.taxIds || []))];
  const taxes = taxIds.length ? await QuoteTaxRate.find({ _id: { $in: taxIds } }) : [];
  const taxById = new Map(taxes.map((t) => [String(t._id), t]));

  return items.map((item) => {
    const ids = [...new Set(item.taxIds || [])];
    if (ids.length > MAX_TAXES_PER_LINE) {
      throw new AppError(`Up to ${MAX_TAXES_PER_LINE} tax rates per line item`, 400, 'TOO_MANY_TAXES');
    }
    return {
      courseId: item.courseId || null,
      name: item.name,
      description: item.description || '',
      price: round2(item.price),
      quantity: item.quantity,
      taxes: ids.map((id) => {
        const t = taxById.get(String(id));
        if (!t) throw new AppError('Selected tax rate no longer exists', 400, 'TAX_NOT_FOUND');
        return { taxId: t._id, name: t.name, rate: t.rate, isDeduction: t.isDeduction };
      }),
    };
  });
}

async function assertCustomer(customerId) {
  if (!mongoose.isValidObjectId(customerId)) throw new AppError('Customer not found', 400, 'CUSTOMER_NOT_FOUND');
  const exists = await QuoteCustomer.exists({ _id: customerId, deletedAt: null });
  if (!exists) throw new AppError('Customer not found', 400, 'CUSTOMER_NOT_FOUND');
}

export function getDefaults() {
  return { notes: DEFAULT_NOTES, terms: DEFAULT_TERMS, paymentTerms: PAYMENT_TERMS, company: COMPANY };
}

export async function listQuotations({ page = 1, limit = 20, search = '', status } = {}) {
  const filter = { deletedAt: null };
  const today = startOfToday();
  const open = [QUOTE_STATUS.DRAFT, QUOTE_STATUS.SENT];

  if (status === 'expired') {
    filter.status = { $in: open };
    filter.expirationDate = { $lt: today };
  } else if (status === QUOTE_STATUS.DRAFT || status === QUOTE_STATUS.SENT) {
    filter.status = status;
    filter.$or = [{ expirationDate: null }, { expirationDate: { $gte: today } }];
  } else if (status) {
    filter.status = status;
  }

  const term = String(search || '').trim();
  if (term) {
    const rx = new RegExp(escapeRegex(term), 'i');
    const customers = await QuoteCustomer.find(
      { $or: [{ firstName: rx }, { lastName: rx }, { email: rx }, { company: rx }] },
      { _id: 1 }
    ).limit(200);
    const or = [{ title: rx }, { customer: { $in: customers.map((c) => c._id) } }];
    const num = Number(term.replace(/^#/, ''));
    if (Number.isInteger(num) && num > 0) or.push({ quoteNumber: num }, { 'invoice.invoiceNumber': num });
    filter.$and = [...(filter.$and || []), { $or: or }];
  }

  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    Quotation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('customer'),
    Quotation.countDocuments(filter),
  ]);
  return {
    data: rows.map(serializeQuotation),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 0 },
  };
}

export async function quotationStats() {
  const today = startOfToday();
  const open = [QUOTE_STATUS.DRAFT, QUOTE_STATUS.SENT];
  const base = { deletedAt: null };
  const notExpired = { $or: [{ expirationDate: null }, { expirationDate: { $gte: today } }] };
  const [all, draft, sent, accepted, invoiced, expired, invoicedDocs] = await Promise.all([
    Quotation.countDocuments(base),
    Quotation.countDocuments({ ...base, status: QUOTE_STATUS.DRAFT, ...notExpired }),
    Quotation.countDocuments({ ...base, status: QUOTE_STATUS.SENT, ...notExpired }),
    Quotation.countDocuments({ ...base, status: QUOTE_STATUS.ACCEPTED }),
    Quotation.countDocuments({ ...base, status: QUOTE_STATUS.INVOICED }),
    Quotation.countDocuments({ ...base, status: { $in: open }, expirationDate: { $lt: today } }),
    Quotation.find({ ...base, status: QUOTE_STATUS.INVOICED }, { items: 1, discountPercent: 1 }).lean(),
  ]);
  const invoicedValue = round2(
    invoicedDocs.reduce((sum, q) => sum + computeTotals(q.items, q.discountPercent).total, 0)
  );
  return { all, draft, sent, accepted, invoiced, expired, invoicedValue };
}

export async function getQuotation(id) {
  return serializeQuotation(await loadQuotation(id));
}

export async function createQuotation(req, input) {
  await assertCustomer(input.customerId);
  const items = await normalizeItems(input.items);
  const quoteNumber = await nextSequence('quote', QUOTE_SEQ_START);
  const q = await Quotation.create({
    quoteNumber,
    title: input.title,
    customer: input.customerId,
    issueDate: new Date(),
    expirationDate: input.expirationDate || null,
    paymentTerms: input.paymentTerms || 'due_on_receipt',
    items,
    discountPercent: input.discountPercent || 0,
    notes: input.notes ?? DEFAULT_NOTES,
    terms: input.terms ?? DEFAULT_TERMS,
    createdBy: req.user?._id || null,
  });
  return getQuotation(q._id);
}

export async function updateQuotation(id, input) {
  const q = await loadQuotation(id);
  if (q.status === QUOTE_STATUS.INVOICED) {
    throw new AppError('Invoiced quotes cannot be edited', 409, 'QUOTE_INVOICED');
  }
  if (input.customerId) {
    await assertCustomer(input.customerId);
    q.customer = input.customerId;
  }
  if (input.items) q.items = await normalizeItems(input.items);
  for (const key of ['title', 'expirationDate', 'paymentTerms', 'discountPercent', 'notes', 'terms']) {
    if (input[key] !== undefined) q[key] = input[key];
  }
  await q.save();
  return getQuotation(q._id);
}

export async function deleteQuotation(id) {
  const q = await loadQuotation(id);
  q.deletedAt = new Date();
  q.shareToken = null;
  if (q.invoice) q.invoice.shareToken = null;
  await q.save();
  return { id: String(q._id) };
}

export async function duplicateQuotation(req, id) {
  const src = await loadQuotation(id);
  const quoteNumber = await nextSequence('quote', QUOTE_SEQ_START);
  const days = src.expirationDate && src.issueDate
    ? Math.max(Math.round((src.expirationDate - src.issueDate) / 86_400_000), 1)
    : 30;
  const copy = await Quotation.create({
    quoteNumber,
    title: `${src.title} (Copy)`.slice(0, 200),
    customer: src.customer._id,
    issueDate: new Date(),
    expirationDate: addDays(new Date(), days),
    paymentTerms: src.paymentTerms,
    items: src.items.map((i) => (typeof i.toObject === 'function' ? i.toObject() : i)),
    discountPercent: src.discountPercent,
    notes: src.notes,
    terms: src.terms,
    createdBy: req.user?._id || null,
  });
  return getQuotation(copy._id);
}

export async function markAccepted(id) {
  const q = await loadQuotation(id);
  if (q.status === QUOTE_STATUS.INVOICED) {
    throw new AppError('Quote is already invoiced', 409, 'QUOTE_INVOICED');
  }
  q.status = QUOTE_STATUS.ACCEPTED;
  q.acceptedAt = new Date();
  await q.save();
  return getQuotation(q._id);
}

/** Sharing or emailing a draft moves it to Sent; later stages are kept. */
export async function markSent(q, emailedTo = null) {
  if (q.status === QUOTE_STATUS.DRAFT) q.status = QUOTE_STATUS.SENT;
  q.sentAt = new Date();
  if (emailedTo) q.lastEmailedTo = emailedTo;
  await q.save();
}

export async function ensureShareToken(id, kind = 'quote', { markAsSent = true } = {}) {
  const q = await loadQuotation(id);
  if (kind === 'invoice') {
    if (!q.invoice?.invoiceNumber) throw new AppError('Quote has not been invoiced', 409, 'NOT_INVOICED');
    if (!q.invoice.shareToken) {
      q.invoice.shareToken = crypto.randomBytes(24).toString('hex');
      await q.save();
    }
    return { quotation: q, token: q.invoice.shareToken };
  }
  if (!q.shareToken) q.shareToken = crypto.randomBytes(24).toString('hex');
  if (markAsSent) await markSent(q);
  else await q.save();
  return { quotation: q, token: q.shareToken };
}

export async function convertToInvoice(id) {
  const q = await loadQuotation(id);
  if (q.status === QUOTE_STATUS.INVOICED && q.invoice?.invoiceNumber) {
    return getQuotation(q._id);
  }
  if (q.status !== QUOTE_STATUS.ACCEPTED) {
    throw new AppError('Mark the quote as accepted before converting it to an invoice', 409, 'QUOTE_NOT_ACCEPTED');
  }
  const invoiceNumber = await nextSequence('quote_invoice', INVOICE_SEQ_START);
  const issueDate = new Date();
  const termDays = PAYMENT_TERMS[q.paymentTerms]?.days ?? 0;
  q.invoice = {
    invoiceNumber,
    issueDate,
    dueDate: addDays(issueDate, termDays),
    amountPaid: 0,
    shareToken: null,
    sentAt: null,
  };
  q.status = QUOTE_STATUS.INVOICED;
  await q.save();
  return getQuotation(q._id);
}

export async function updateInvoicePayment(id, amountPaid) {
  const q = await loadQuotation(id);
  if (!q.invoice?.invoiceNumber) throw new AppError('Quote has not been invoiced', 409, 'NOT_INVOICED');
  q.invoice.amountPaid = round2(amountPaid);
  await q.save();
  return getQuotation(q._id);
}

export async function listCourseOptions() {
  const rows = await Course.find(
    { deletedAt: null },
    { title: 1, regularPrice: 1, salePrice: 1, courseType: 1, status: 1, shortDescription: 1 }
  )
    .sort({ title: 1 })
    .limit(500)
    .lean();
  return rows.map((c) => ({
    id: String(c._id),
    title: c.title,
    price: c.salePrice != null && c.salePrice > 0 ? c.salePrice : c.regularPrice || 0,
    regularPrice: c.regularPrice || 0,
    courseType: c.courseType || null,
    status: c.status,
    description: c.shortDescription || '',
  }));
}
