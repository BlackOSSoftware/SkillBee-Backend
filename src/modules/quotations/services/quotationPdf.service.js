import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import { COMPANY, formatInvoiceNumber, formatQuoteNumber, serializeQuotation } from './quotation.service.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, '../../../..');
const FONT_DIR = path.join(backendRoot, 'assets', 'fonts');
const LOGO = path.join(backendRoot, 'public', 'brand', 'skillbee-logo.jpg');

const C = {
  brand: '#0b6391',
  brandSoft: '#e8f2f8',
  ink: '#171a29',
  muted: '#5b6178',
  line: '#dfe3ec',
  zebra: '#f7f9fc',
  danger: '#b42318',
};

const money = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

function registerFonts(doc) {
  const regular = path.join(FONT_DIR, 'NotoSans-Regular.ttf');
  const bold = path.join(FONT_DIR, 'NotoSans-Bold.ttf');
  const semi = path.join(FONT_DIR, 'NotoSans-SemiBold.ttf');
  if (fs.existsSync(regular) && fs.existsSync(bold)) {
    doc.registerFont('R', regular);
    doc.registerFont('B', bold);
    doc.registerFont('S', fs.existsSync(semi) ? semi : bold);
  } else {
    doc.registerFont('R', 'Helvetica');
    doc.registerFont('B', 'Helvetica-Bold');
    doc.registerFont('S', 'Helvetica-Bold');
  }
}

function customerLines(c) {
  if (!c) return { name: '—', address: [], extra: [] };
  const a = c.address || {};
  const address = [
    c.company,
    [a.street, a.street2].filter(Boolean).join(', '),
    [a.city, [a.state, a.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    a.country,
  ].filter((l) => l && String(l).trim());
  const phone = c.phone?.number ? `Phone: ${[c.phone.code, c.phone.number].filter(Boolean).join(' ')}` : null;
  const gst = c.customFields?.gstNo ? `GSTIN: ${c.customFields.gstNo}` : null;
  return { name: c.fullName, address, extra: [c.email, phone, gst].filter(Boolean) };
}

/**
 * Renders a branded quote or invoice PDF and resolves with the file buffer.
 * @param {object} quotationDoc populated Quotation document (customer populated)
 * @param {'quote'|'invoice'} kind
 */
export function renderQuotationPdf(quotationDoc, kind = 'quote') {
  const q = serializeQuotation(quotationDoc);
  const isInvoice = kind === 'invoice';

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 40, left: 40, right: 40, bottom: 70 },
      bufferPages: true,
      info: { Title: pdfTitle(q, kind) },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    registerFonts(doc);

    const L = 40;
    const W = doc.page.width - 80;
    const R = L + W;
    const bottom = () => doc.page.height - 70;
    const accentBar = () => {
      const prevFill = doc._fillColor;
      doc.rect(0, 0, doc.page.width, 6).fill(C.brand);
      if (prevFill) doc.fillColor(...prevFill);
    };
    // Long notes/terms flow onto new pages automatically; keep the accent bar on those too.
    doc.on('pageAdded', accentBar);
    const newPage = () => {
      doc.addPage();
      y = 40;
    };

    accentBar();

    // ---- header: logo + document meta
    let y = 30;
    if (fs.existsSync(LOGO)) {
      try {
        doc.image(LOGO, L, y, { fit: [150, 48] });
      } catch {
        doc.font('B').fontSize(20).fillColor(C.brand).text('SkillBee', L, y + 8);
      }
    } else {
      doc.font('B').fontSize(20).fillColor(C.brand).text('SkillBee', L, y + 8);
    }

    doc.font('B').fontSize(20).fillColor(C.ink).text(isInvoice ? 'Invoice' : 'Price Quote', L, y, { width: W, align: 'right' });
    const metaRows = isInvoice
      ? [
          ['Invoice', q.invoice?.invoiceLabel || '—'],
          ['Ref', `Price Quote ${q.quoteLabel}`],
          ['Issue Date', fmtDate(q.invoice?.issueDate)],
          ['Due Date', fmtDate(q.invoice?.dueDate)],
        ]
      : [
          ['Quote', q.quoteLabel],
          ['Issue Date', fmtDate(q.issueDate)],
          ['Valid Until', fmtDate(q.expirationDate)],
          ['Payment Terms', q.paymentTermsLabel],
        ];
    let my = y + 30;
    for (const [k, v] of metaRows) {
      doc.font('R').fontSize(9).fillColor(C.muted).text(`${k}: `, R - 230, my, { width: 100, align: 'right', continued: false });
      doc.font('S').fontSize(9).fillColor(C.ink).text(v, R - 125, my, { width: 125, align: 'right' });
      my += 14;
    }

    // ---- from / bill to
    y = Math.max(my, 100) + 14;
    doc.moveTo(L, y).lineTo(R, y).lineWidth(0.8).strokeColor(C.line).stroke();
    y += 14;
    const colW = (W - 20) / 2;

    const block = (x, label, title, lines, extra = []) => {
      let by = y;
      doc.font('B').fontSize(8).fillColor(C.brand).text(label.toUpperCase(), x, by, { width: colW, characterSpacing: 0.6 });
      by += 13;
      doc.font('B').fontSize(11).fillColor(C.ink).text(title, x, by, { width: colW });
      by = doc.y + 2;
      doc.font('R').fontSize(9).fillColor(C.muted);
      for (const line of lines) {
        doc.text(line, x, by, { width: colW });
        by = doc.y + 1;
      }
      if (extra.length) {
        by += 4;
        doc.font('S').fontSize(8).fillColor(C.ink).text('Additional Customer Info:', x, by, { width: colW });
        by = doc.y + 1;
        doc.font('R').fontSize(9).fillColor(C.muted);
        for (const line of extra) {
          doc.text(line, x, by, { width: colW });
          by = doc.y + 1;
        }
      }
      return by;
    };

    const cust = customerLines(q.customer);
    const fromEnd = block(L, 'From', COMPANY.name, [
      ...COMPANY.addressLines,
      COMPANY.email,
      `Phone: ${COMPANY.phone}`,
      `Company ID: ${COMPANY.companyId}`,
    ]);
    const toEnd = block(L + colW + 20, 'Bill to', cust.name, cust.address, cust.extra);
    y = Math.max(fromEnd, toEnd) + 16;

    // ---- title
    doc.roundedRect(L, y, W, 30, 6).fill(C.brandSoft);
    doc.font('B').fontSize(12).fillColor(C.ink).text(q.title, L + 12, y + 8, { width: W - 24, ellipsis: true, height: 16 });
    y += 44;

    // ---- items table
    const cols = [
      { key: 'name', label: 'Product or Service', w: W - 270, align: 'left' },
      { key: 'qty', label: 'Quantity', w: 60, align: 'right' },
      { key: 'price', label: 'Price', w: 95, align: 'right' },
      { key: 'total', label: 'Line Total', w: 115, align: 'right' },
    ];
    const drawHeader = () => {
      doc.rect(L, y, W, 24).fill(C.brand);
      let x = L;
      for (const col of cols) {
        doc.font('B').fontSize(9).fillColor('#ffffff').text(col.label, x + 8, y + 7, { width: col.w - 16, align: col.align });
        x += col.w;
      }
      y += 24;
    };
    drawHeader();

    q.items.forEach((item, idx) => {
      const nameW = cols[0].w - 16;
      doc.font('S').fontSize(10);
      const nameH = doc.heightOfString(item.name, { width: nameW });
      doc.font('R').fontSize(8.5);
      const descH = item.description ? doc.heightOfString(item.description, { width: nameW }) + 3 : 0;
      const taxText = item.taxes.length
        ? `Tax: ${item.taxes.map((t) => `${t.name} (${t.rate}%)${t.isDeduction ? ' – deducted' : ''}`).join(', ')}`
        : '';
      const taxH = taxText ? doc.heightOfString(taxText, { width: nameW }) + 3 : 0;
      const rowH = Math.max(nameH + descH + taxH + 16, 30);

      if (y + rowH > bottom()) {
        newPage();
        drawHeader();
      }
      if (idx % 2 === 1) doc.rect(L, y, W, rowH).fill(C.zebra);

      let ty = y + 8;
      doc.font('S').fontSize(10).fillColor(C.ink).text(item.name, L + 8, ty, { width: nameW });
      ty += nameH + 3;
      if (item.description) {
        doc.font('R').fontSize(8.5).fillColor(C.muted).text(item.description, L + 8, ty, { width: nameW });
        ty += descH;
      }
      if (taxText) doc.font('R').fontSize(8).fillColor(C.brand).text(taxText, L + 8, ty, { width: nameW });

      let x = L + cols[0].w;
      const cells = [String(item.quantity), money(item.price), money(item.lineTotal)];
      cells.forEach((val, i) => {
        const col = cols[i + 1];
        doc.font(i === 2 ? 'S' : 'R').fontSize(10).fillColor(C.ink).text(val, x + 8, y + 8, { width: col.w - 16, align: 'right' });
        x += col.w;
      });
      y += rowH;
      doc.moveTo(L, y).lineTo(R, y).lineWidth(0.5).strokeColor(C.line).stroke();
    });

    // ---- totals
    const totalRows = [['Subtotal', money(q.subtotal)]];
    if (q.discount > 0) totalRows.push([`Discount (${q.discountPercent}%)`, `-${money(q.discount)}`]);
    if (q.taxes.length) {
      totalRows.push(['__label__', 'Tax breakdown']);
      for (const t of q.taxes) totalRows.push([`${t.name} (${t.rate}%)`, `${t.isDeduction ? '-' : ''}${money(t.amount)}`]);
      totalRows.push(['Tax total', money(q.taxTotal)]);
    }
    const boxW = 250;
    const neededH = totalRows.length * 18 + (isInvoice ? 3 * 22 : 30) + 20;
    y += 14;
    if (y + neededH > bottom()) newPage();
    const bx = R - boxW;
    for (const [k, v] of totalRows) {
      if (k === '__label__') {
        doc.font('B').fontSize(8).fillColor(C.brand).text(v.toUpperCase(), bx, y + 2, { width: boxW, characterSpacing: 0.5 });
      } else {
        doc.font('R').fontSize(9.5).fillColor(C.muted).text(k, bx, y, { width: boxW - 110 });
        doc.font('S').fontSize(9.5).fillColor(C.ink).text(v, bx + boxW - 120, y, { width: 120, align: 'right' });
      }
      y += 18;
    }

    const bigRow = (label, value, strong = false, color = C.ink) => {
      if (strong) {
        doc.roundedRect(bx - 10, y - 4, boxW + 10, 26, 5).fill(C.brand);
        doc.font('B').fontSize(11).fillColor('#ffffff').text(label, bx, y + 2, { width: boxW - 130 });
        doc.font('B').fontSize(11).fillColor('#ffffff').text(value, bx + boxW - 140, y + 2, { width: 130, align: 'right' });
        y += 30;
      } else {
        doc.font('S').fontSize(10).fillColor(C.ink).text(label, bx, y, { width: boxW - 120 });
        doc.font('B').fontSize(10).fillColor(color).text(value, bx + boxW - 130, y, { width: 130, align: 'right' });
        y += 20;
      }
    };
    y += 4;
    doc.moveTo(bx, y - 4).lineTo(R, y - 4).lineWidth(0.8).strokeColor(C.line).stroke();
    if (isInvoice) {
      bigRow('Invoice Total', money(q.total), true);
      bigRow('Amount Paid', money(q.invoice?.amountPaid));
      bigRow('Balance Due', money(q.invoice?.balanceDue), false, (q.invoice?.balanceDue || 0) > 0 ? C.danger : C.ink);
    } else {
      bigRow('Total price', money(q.total), true);
    }

    // ---- notes & terms
    const section = (label, text) => {
      if (!text?.trim()) return;
      doc.font('R').fontSize(9);
      const h = doc.heightOfString(text, { width: W }) + 30;
      if (y + Math.min(h, 120) > bottom()) newPage();
      doc.font('B').fontSize(10).fillColor(C.brand).text(label, L, y, { width: W });
      y = doc.y + 4;
      doc.font('R').fontSize(9).fillColor(C.muted).text(text, L, y, { width: W, lineGap: 2 });
      y = doc.y + 14;
    };
    y += 14;
    section('Notes', q.notes);
    if (!isInvoice) section('Terms', q.terms);

    // ---- footer on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      // Footer sits inside the bottom margin; zero it so pdfkit doesn't spill onto a new page.
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - 45;
      doc.moveTo(L, fy - 8).lineTo(R, fy - 8).lineWidth(0.5).strokeColor(C.line).stroke();
      doc
        .font('R')
        .fontSize(8)
        .fillColor(C.muted)
        .text(`${COMPANY.name} · ${COMPANY.email} · ${COMPANY.phone}`, L, fy, { width: W - 80, lineBreak: false });
      doc.text(`Page ${i - range.start + 1} of ${range.count}`, R - 80, fy, { width: 80, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}

export function pdfTitle(q, kind) {
  const label = kind === 'invoice' ? `Invoice ${q.invoice?.invoiceLabel || ''}` : `Price Quote ${q.quoteLabel}`;
  return `${label} - ${q.title}`.trim();
}

export function pdfFileName(q, kind) {
  const serial = kind === 'invoice' ? `Invoice-${String(q.invoice?.invoiceNumber || '').padStart(7, '0')}` : `Quote-${q.quoteNumber}`;
  const slug = String(q.title || '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 50);
  return `SkillBee-${serial}${slug ? `-${slug}` : ''}.pdf`;
}

export { formatInvoiceNumber, formatQuoteNumber };
