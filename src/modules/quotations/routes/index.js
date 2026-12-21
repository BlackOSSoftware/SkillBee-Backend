import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../../config/env.js';
import { authenticate } from '../../../middleware/authenticate.js';
import { requireAdminAccess } from '../../../middleware/authorize.js';
import { validateRequest } from '../../../middleware/validate.js';
import { objectId } from '../../courses/validators/common.js';
import { PAYMENT_TERMS, QUOTE_STATUS_FILTERS } from '../models.js';
import * as service from '../services/quotation.service.js';
import { defaultEmailContent, emailQuotationPdf } from '../services/quotationMail.service.js';
import { pdfFileName, renderQuotationPdf } from '../services/quotationPdf.service.js';

const idParam = z.object({ id: objectId });
const kindQuery = z.object({
  kind: z.enum(['quote', 'invoice']).default('quote'),
  disposition: z.enum(['inline', 'attachment']).default('attachment'),
});

const optionalText = (max) => z.string().trim().max(max).optional().default('');

const customerBody = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: optionalText(80),
    email: z.string().trim().email('Enter a valid email').max(200),
    phone: z
      .object({
        type: z.string().trim().max(20).optional().default('mobile'),
        code: z.string().trim().max(6).optional().default('+91'),
        number: z.string().trim().min(5, 'Phone number is required').max(20),
      })
      .strict(),
    company: optionalText(200),
    address: z
      .object({
        type: z.string().trim().max(20).optional().default('billing'),
        street: optionalText(300),
        street2: optionalText(300),
        city: optionalText(120),
        state: optionalText(120),
        zip: optionalText(20),
        country: optionalText(120),
      })
      .strict()
      .optional(),
    labels: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
    assignee: objectId.nullable().optional(),
    customFields: z
      .object({
        department: optionalText(200),
        totalExperience: optionalText(20),
        courseInterested: optionalText(200),
        comments: optionalText(200),
        gstNo: optionalText(200),
      })
      .strict()
      .optional(),
  })
  .strict();

const taxBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    rate: z.coerce.number().min(0).max(100),
    isDeduction: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

const lineItem = z
  .object({
    courseId: objectId.nullable().optional(),
    name: z.string().trim().min(1, 'Product name is required').max(200),
    description: z.string().trim().max(4000).optional().default(''),
    price: z.coerce.number().min(0).max(100_000_000),
    quantity: z.coerce.number().int().min(1).max(100000),
    taxIds: z.array(objectId).max(2, 'Up to 2 tax rates per line item').optional().default([]),
  })
  .strict();

const quoteBody = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200),
    customerId: objectId,
    expirationDate: z.coerce.date().nullable().optional(),
    paymentTerms: z.enum(Object.keys(PAYMENT_TERMS)).optional(),
    items: z.array(lineItem).min(1, 'Add at least one product or service').max(100),
    discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
    notes: z.string().max(10000).optional(),
    terms: z.string().max(10000).optional(),
  })
  .strict();

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  status: z.enum(QUOTE_STATUS_FILTERS).optional(),
});

const emailBody = z
  .object({
    kind: z.enum(['quote', 'invoice']).optional().default('quote'),
    to: z.string().trim().email(),
    cc: z.string().trim().email().optional().or(z.literal('')),
    subject: z.string().trim().max(200).optional(),
    message: z.string().trim().max(10000).optional(),
  })
  .strict();

function publicBase(req) {
  const configured = (env.BACKEND_PUBLIC_URL || '').replace(/\/$/, '');
  return configured || `${req.protocol}://${req.get('host')}`;
}

function shareUrl(req, apiPrefix, token, kind) {
  return `${publicBase(req)}${apiPrefix}/public/quotes/${kind === 'invoice' ? 'invoice/' : ''}${token}`;
}

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

async function sendPdf(res, quotationDoc, kind, disposition) {
  const q = service.serializeQuotation(quotationDoc);
  const pdf = await renderQuotationPdf(quotationDoc, kind);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${pdfFileName(q, kind)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
}

export function mountQuotationRoutes(app, apiPrefix) {
  const admin = Router();
  admin.use(authenticate, requireAdminAccess());

  admin.get('/meta/defaults', handle(async (_req, res) => res.json({ success: true, data: service.getDefaults() })));
  admin.get('/meta/courses', handle(async (_req, res) => res.json({ success: true, data: await service.listCourseOptions() })));
  admin.get('/stats', handle(async (_req, res) => res.json({ success: true, data: await service.quotationStats() })));

  // Tax rates
  admin.get('/taxes', handle(async (_req, res) => res.json({ success: true, data: await service.listTaxes() })));
  admin.post('/taxes', validateRequest({ body: taxBody }), handle(async (req, res) => {
    res.status(201).json({ success: true, data: await service.createTax(req.body) });
  }));
  admin.patch('/taxes/:id', validateRequest({ params: idParam, body: taxBody.partial() }), handle(async (req, res) => {
    res.json({ success: true, data: await service.updateTax(req.params.id, req.body) });
  }));
  admin.delete('/taxes/:id', validateRequest({ params: idParam }), handle(async (req, res) => {
    res.json({ success: true, data: await service.deleteTax(req.params.id) });
  }));

  // Customers
  admin.get(
    '/customers',
    validateRequest({ query: z.object({ search: z.string().trim().max(200).optional(), limit: z.coerce.number().int().min(1).max(50).optional() }) }),
    handle(async (req, res) => res.json({ success: true, data: await service.listCustomers(req.query) }))
  );
  admin.post('/customers', validateRequest({ body: customerBody }), handle(async (req, res) => {
    res.status(201).json({ success: true, data: await service.createCustomer(req.body) });
  }));
  admin.patch('/customers/:id', validateRequest({ params: idParam, body: customerBody.partial() }), handle(async (req, res) => {
    res.json({ success: true, data: await service.updateCustomer(req.params.id, req.body) });
  }));

  // Quotations
  admin.get('/', validateRequest({ query: listQuery }), handle(async (req, res) => {
    res.json({ success: true, ...(await service.listQuotations(req.query)) });
  }));
  admin.post('/', validateRequest({ body: quoteBody }), handle(async (req, res) => {
    res.status(201).json({ success: true, data: await service.createQuotation(req, req.body) });
  }));
  admin.get('/:id', validateRequest({ params: idParam }), handle(async (req, res) => {
    res.json({ success: true, data: await service.getQuotation(req.params.id) });
  }));
  admin.patch('/:id', validateRequest({ params: idParam, body: quoteBody.partial() }), handle(async (req, res) => {
    res.json({ success: true, data: await service.updateQuotation(req.params.id, req.body) });
  }));
  admin.delete('/:id', validateRequest({ params: idParam }), handle(async (req, res) => {
    res.json({ success: true, data: await service.deleteQuotation(req.params.id) });
  }));
  admin.post('/:id/duplicate', validateRequest({ params: idParam }), handle(async (req, res) => {
    res.status(201).json({ success: true, data: await service.duplicateQuotation(req, req.params.id) });
  }));
  admin.post('/:id/accept', validateRequest({ params: idParam }), handle(async (req, res) => {
    res.json({ success: true, data: await service.markAccepted(req.params.id) });
  }));
  admin.post('/:id/convert-invoice', validateRequest({ params: idParam }), handle(async (req, res) => {
    res.json({ success: true, data: await service.convertToInvoice(req.params.id) });
  }));
  admin.patch(
    '/:id/invoice/payment',
    validateRequest({ params: idParam, body: z.object({ amountPaid: z.coerce.number().min(0).max(1_000_000_000) }).strict() }),
    handle(async (req, res) => {
      res.json({ success: true, data: await service.updateInvoicePayment(req.params.id, req.body.amountPaid) });
    })
  );

  admin.get('/:id/pdf', validateRequest({ params: idParam, query: kindQuery }), handle(async (req, res) => {
    const q = await service.getQuotationDoc(req.params.id);
    if (req.query.kind === 'invoice' && !q.invoice?.invoiceNumber) {
      return res.status(409).json({ success: false, error: { code: 'NOT_INVOICED', message: 'Quote has not been invoiced' } });
    }
    await sendPdf(res, q, req.query.kind, req.query.disposition);
  }));

  admin.post(
    '/:id/share-link',
    validateRequest({ params: idParam, body: z.object({ kind: z.enum(['quote', 'invoice']).optional().default('quote') }).strict() }),
    handle(async (req, res) => {
      const { quotation, token } = await service.ensureShareToken(req.params.id, req.body.kind);
      res.json({
        success: true,
        data: { url: shareUrl(req, apiPrefix, token, req.body.kind), quotation: service.serializeQuotation(quotation) },
      });
    })
  );

  admin.get(
    '/:id/email-defaults',
    validateRequest({ params: idParam, query: z.object({ kind: z.enum(['quote', 'invoice']).default('quote') }) }),
    handle(async (req, res) => {
      const q = await service.getQuotationDoc(req.params.id);
      res.json({ success: true, data: { ...defaultEmailContent(q, req.query.kind), to: q.customer?.email || '' } });
    })
  );

  admin.post('/:id/send', validateRequest({ params: idParam, body: emailBody }), handle(async (req, res) => {
    const { kind, to, cc, subject, message } = req.body;
    const q = await service.getQuotationDoc(req.params.id);
    if (kind === 'invoice' && !q.invoice?.invoiceNumber) {
      return res.status(409).json({ success: false, error: { code: 'NOT_INVOICED', message: 'Quote has not been invoiced' } });
    }
    const { token } = await service.ensureShareToken(req.params.id, kind, { markAsSent: false });
    const fresh = await service.getQuotationDoc(req.params.id);
    const result = await emailQuotationPdf({
      quotationDoc: fresh,
      kind,
      to,
      cc: cc || undefined,
      subject,
      message,
      viewUrl: shareUrl(req, apiPrefix, token, kind),
      actorId: req.user?._id,
    });
    if (kind === 'invoice') {
      fresh.invoice.sentAt = new Date();
      await fresh.save();
    } else {
      await service.markSent(fresh, to);
    }
    res.json({ success: true, data: { ...result, quotation: await service.getQuotation(req.params.id) } });
  }));

  app.use(`${apiPrefix}/admin/quotations`, admin);

  // Public share links — anyone with the link can view the PDF.
  const pub = Router();
  const tokenParam = z.object({ token: z.string().trim().min(20).max(100) });
  pub.get('/invoice/:token', validateRequest({ params: tokenParam }), handle(async (req, res) => {
    const q = await service.getQuotationByToken(req.params.token, 'invoice');
    await sendPdf(res, q, 'invoice', 'inline');
  }));
  pub.get('/:token', validateRequest({ params: tokenParam }), handle(async (req, res) => {
    const q = await service.getQuotationByToken(req.params.token, 'quote');
    await sendPdf(res, q, 'quote', 'inline');
  }));
  app.use(`${apiPrefix}/public/quotes`, pub);
}
