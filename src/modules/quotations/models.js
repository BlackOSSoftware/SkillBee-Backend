import mongoose from 'mongoose';

export const QUOTE_STATUS = Object.freeze({
  DRAFT: 'draft',
  SENT: 'sent',
  ACCEPTED: 'accepted',
  INVOICED: 'invoiced',
});

/** `expired` is derived (draft/sent past the expiration date), never stored. */
export const QUOTE_STATUS_FILTERS = Object.freeze([...Object.values(QUOTE_STATUS), 'expired']);

export const PAYMENT_TERMS = Object.freeze({
  due_on_receipt: { label: 'Due on receipt', days: 0 },
  net_15: { label: 'Net 15', days: 15 },
  net_30: { label: 'Net 30', days: 30 },
  net_60: { label: 'Net 60', days: 60 },
});

const customerSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, trim: true, maxlength: 80, default: '' },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    phone: {
      type: { type: String, trim: true, maxlength: 20, default: 'mobile' },
      code: { type: String, trim: true, maxlength: 6, default: '+91' },
      number: { type: String, required: true, trim: true, maxlength: 20 },
    },
    company: { type: String, trim: true, maxlength: 200, default: '' },
    address: {
      type: { type: String, trim: true, maxlength: 20, default: 'billing' },
      street: { type: String, trim: true, maxlength: 300, default: '' },
      street2: { type: String, trim: true, maxlength: 300, default: '' },
      city: { type: String, trim: true, maxlength: 120, default: '' },
      state: { type: String, trim: true, maxlength: 120, default: '' },
      zip: { type: String, trim: true, maxlength: 20, default: '' },
      country: { type: String, trim: true, maxlength: 120, default: 'India' },
    },
    labels: { type: [String], default: [] },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    customFields: {
      department: { type: String, trim: true, maxlength: 200, default: '' },
      totalExperience: { type: String, trim: true, maxlength: 20, default: '' },
      courseInterested: { type: String, trim: true, maxlength: 200, default: '' },
      comments: { type: String, trim: true, maxlength: 200, default: '' },
      gstNo: { type: String, trim: true, maxlength: 200, default: '' },
    },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false }
);
customerSchema.index({ firstName: 'text', lastName: 'text', email: 'text', company: 'text' });

export const QuoteCustomer = mongoose.model('QuoteCustomer', customerSchema);

const taxRateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    rate: { type: Number, required: true, min: 0, max: 100 },
    /** Deductions (e.g. TDS) reduce the total instead of adding to it. */
    isDeduction: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false }
);

export const QuoteTaxRate = mongoose.model('QuoteTaxRate', taxRateSchema);

const lineTaxSchema = new mongoose.Schema(
  {
    taxId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuoteTaxRate', default: null },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    rate: { type: Number, required: true, min: 0, max: 100 },
    isDeduction: { type: Boolean, default: false },
  },
  { _id: false }
);

const lineItemSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 4000, default: '' },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 100000 },
    taxes: { type: [lineTaxSchema], default: [] },
  },
  { _id: false }
);

const quotationSchema = new mongoose.Schema(
  {
    quoteNumber: { type: Number, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'QuoteCustomer', required: true },
    issueDate: { type: Date, default: Date.now },
    expirationDate: { type: Date, default: null },
    paymentTerms: { type: String, enum: Object.keys(PAYMENT_TERMS), default: 'due_on_receipt' },
    items: { type: [lineItemSchema], default: [] },
    discountPercent: { type: Number, min: 0, max: 100, default: 0 },
    notes: { type: String, trim: true, maxlength: 10000, default: '' },
    terms: { type: String, trim: true, maxlength: 10000, default: '' },
    status: { type: String, enum: Object.values(QUOTE_STATUS), default: QUOTE_STATUS.DRAFT, index: true },
    shareToken: { type: String, default: null, index: true },
    sentAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    lastEmailedTo: { type: String, default: null },
    invoice: {
      invoiceNumber: { type: Number, default: null },
      issueDate: { type: Date, default: null },
      dueDate: { type: Date, default: null },
      amountPaid: { type: Number, min: 0, default: 0 },
      shareToken: { type: String, default: null },
      sentAt: { type: Date, default: null },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false }
);
quotationSchema.index({ deletedAt: 1, createdAt: -1 });
quotationSchema.index({ 'invoice.invoiceNumber': 1 }, { unique: true, partialFilterExpression: { 'invoice.invoiceNumber': { $type: 'number' } } });

export const Quotation = mongoose.model('Quotation', quotationSchema);

const counterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false }
);

export const QuotationCounter = mongoose.model('QuotationCounter', counterSchema);

export async function nextSequence(key, startAt = 0) {
  await QuotationCounter.updateOne({ key }, { $setOnInsert: { seq: startAt } }, { upsert: true });
  const doc = await QuotationCounter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { new: true });
  return doc.seq;
}
