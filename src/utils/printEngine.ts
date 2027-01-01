/**
 * High-fidelity printing and image capture engine for A5 / A4 documents:
 * - Redesigned A5 Invoice (فاتورة أعمال المبيع)
 * - Customer Statement (كشف حساب عميل)
 * - Receipt Voucher (سند قبض نقدي)
 * - Daily Closing Report (تقرير تقفيل اليومية)
 *
 * Uses isolated iframe printing for crisp multi-page output with repeated headers,
 * and html-to-image (pixelRatio: 3) for native-shaped Arabic PNG exports.
 */

import { toPng } from 'html-to-image';

export type PaperSize = 'A5' | 'A4';

export interface PrintColumn {
  header: string;
  key: string;
  align?: 'right' | 'center' | 'left';
  width?: string;
}

export interface InvoiceTotals {
  invoiceTotal: number;
  previousBalance: number;
  paidAmount: number;
  remainingBalance: number;
}

export interface PrintDocumentData {
  type?: 'statement' | 'invoice' | 'receipt' | 'closing';
  title: string;
  subtitle?: string;
  invoiceNumber?: string;
  businessName: string;
  businessSubtitle?: string;
  phone?: string;
  businessPhone?: string;
  address?: string;
  businessAddress?: string;
  currency?: string;
  date: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerAccountNote?: string;
  dateRangeText?: string;
  openingBalance?: number;
  periodDebits?: number;
  periodCredits?: number;
  closingBalance?: number;
  invoiceTotals?: InvoiceTotals;
  tableHeaders?: string[];
  tableRows?: Array<Array<string | number>>;
  columns?: PrintColumn[];
  rows?: Array<Record<string, any>>;
  summaryRows?: Array<{ label: string; value: string }>;
  summaryBoxes?: Array<{ label: string; value: string; color?: string }>;
  footerNote?: string;
  includeNotes?: boolean;
  signatures?: string[];
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNum(value: number): string {
  return (Number(value) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getSummaryColors(color?: string): { bg: string; value: string } {
  switch (color) {
    case 'rose':
    case 'red':
      return { bg: '#FCEEEF', value: '#89212C' };
    case 'emerald':
    case 'green':
      return { bg: '#E8F6EE', value: '#115332' };
    case 'sky':
    case 'blue':
      return { bg: '#E7F4FA', value: '#0D5473' };
    case 'purple':
      return { bg: '#F2EBF7', value: '#4A2766' };
    default:
      return { bg: '#EEF2F8', value: '#162033' };
  }
}

export function normalizeDocData(doc: PrintDocumentData) {
  const headers: string[] = doc.tableHeaders
    ? doc.tableHeaders
    : doc.columns
    ? doc.columns.map(c => c.header)
    : [];

  const columnAligns: Array<'right' | 'center' | 'left'> = doc.columns
    ? doc.columns.map(c => c.align || 'right')
    : headers.map((_, idx) => (idx === 0 ? 'center' : 'right'));

  const columnWidths: Array<string | undefined> = doc.columns
    ? doc.columns.map(c => c.width)
    : headers.map(() => undefined);

  const rows: Array<Array<string | number>> = doc.tableRows
    ? doc.tableRows
    : doc.columns && doc.rows
    ? doc.rows.map(row => doc.columns!.map(col => row[col.key] ?? ''))
    : [];

  const summaries: Array<{ label: string; value: string; color?: string }> = doc.summaryRows
    ? doc.summaryRows
    : doc.summaryBoxes
    ? doc.summaryBoxes.map(s => ({ label: s.label, value: s.value, color: s.color }))
    : [];

  return { headers, columnAligns, columnWidths, rows, summaries };
}

function buildDocumentInnerHTML(doc: PrintDocumentData, paperSize: PaperSize = 'A5'): string {
  const { headers, columnAligns, columnWidths, rows, summaries } = normalizeDocData(doc);
  const contactParts = [doc.phone || doc.businessPhone, doc.address || doc.businessAddress].filter(Boolean);
  const currency = doc.currency || '';
  const signLeft = doc.signatures?.[0] || 'توقيع المستلم';
  const signRight = doc.signatures?.[1] || 'إدارة الحسابات';

  const isInvoice = doc.type === 'invoice' || Boolean(doc.invoiceTotals);

  const rowsHTML =
    rows.length === 0
      ? `<tr>
          <td colspan="${Math.max(headers.length, 1)}" style="padding: 20px 8px; text-align: center; color: #6E7E96; background: #F8FAFD;">
            لا توجد بنود أو حركات مسجلة في هذا المستند.
          </td>
        </tr>`
      : rows
          .map(
            (row, idx) => `
    <tr style="break-inside: avoid; page-break-inside: avoid; background-color: ${idx % 2 === 1 ? '#F4F7FC' : '#FFFFFF'};">
      ${row
        .map((cell, cellIdx) => {
          const align = columnAligns[cellIdx] || (cellIdx === 0 ? 'center' : 'right');
          const isNumeric = typeof cell === 'number' || (String(cell).trim() !== '' && /^-?[\d,.\s]+$/.test(String(cell)));
          return `
        <td style="padding: 6px 5px; text-align: ${align}; vertical-align: top; color: ${cellIdx === row.length - 1 && isInvoice ? '#0D5473' : '#162033'}; font-weight: ${cellIdx === row.length - 1 && isInvoice ? '700' : '400'}; font-variant-numeric: tabular-nums; word-wrap: break-word; overflow-wrap: anywhere; line-height: 1.45;${isNumeric ? ' white-space: nowrap;' : ''}">
          ${escapeHtml(cell)}
        </td>`;
        })
        .join('')}
    </tr>`
          )
          .join('');

  const headersHTML = headers
    .map((h, idx) => {
      const align = columnAligns[idx] || (idx === 0 ? 'center' : 'right');
      const w = columnWidths[idx] ? `width: ${columnWidths[idx]};` : '';
      const radiusStyle =
        headers.length === 1
          ? 'border-radius: 10px 10px 0 0;'
          : idx === 0
          ? 'border-top-right-radius: 10px;'
          : idx === headers.length - 1
          ? 'border-top-left-radius: 10px;'
          : '';
      return `
    <th style="${w} ${radiusStyle} padding: 7px 5px; font-weight: 700; font-size: ${isInvoice ? '7.8pt' : '8.5pt'}; background-color: #7C4BA0; color: #FFFFFF; text-align: ${align}; line-height: 1.3; word-wrap: break-word;">
      ${escapeHtml(h)}
    </th>`;
    })
    .join('');

  // Dedicated Invoice Totals Block (invoice total, previous balance, paid amount, large remaining balance)
  const invoiceTotalsHTML = doc.invoiceTotals
    ? `
    <div style="margin-top: 14px; display: flex; flex-direction: column; gap: 6px; break-inside: avoid; page-break-inside: avoid;">
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
        <div style="background-color: #E7F4FA; padding: 8px 10px; border-radius: 10px; text-align: center;">
          <div style="font-size: 7.5pt; color: #4B5870; font-weight: 600;">إجمالي الفاتورة</div>
          <div style="font-size: 10.5pt; font-weight: 700; color: #0D5473; font-variant-numeric: tabular-nums; margin-top: 2px;">${formatNum(doc.invoiceTotals.invoiceTotal)} ${escapeHtml(currency)}</div>
        </div>
        <div style="background-color: #F2EBF7; padding: 8px 10px; border-radius: 10px; text-align: center;">
          <div style="font-size: 7.5pt; color: #4B5870; font-weight: 600;">الرصيد السابق</div>
          <div style="font-size: 10.5pt; font-weight: 700; color: #4A2766; font-variant-numeric: tabular-nums; margin-top: 2px;">${formatNum(doc.invoiceTotals.previousBalance)} ${escapeHtml(currency)}</div>
        </div>
        <div style="background-color: #E8F6EE; padding: 8px 10px; border-radius: 10px; text-align: center;">
          <div style="font-size: 7.5pt; color: #4B5870; font-weight: 600;">المبلغ المدفوع</div>
          <div style="font-size: 10.5pt; font-weight: 700; color: #115332; font-variant-numeric: tabular-nums; margin-top: 2px;">${formatNum(doc.invoiceTotals.paidAmount)} ${escapeHtml(currency)}</div>
        </div>
      </div>
      <div style="background-color: #162033; color: #FFFFFF; padding: 11px 16px; border-radius: 12px; display: flex; align-items: center; justify-content: space-between;">
        <span style="font-size: 10pt; font-weight: 700;">الرصيد المتبقي المستحق</span>
        <span style="font-size: 15pt; font-weight: 700; font-variant-numeric: tabular-nums; color: ${doc.invoiceTotals.remainingBalance > 0 ? '#FCA5A5' : '#86EFAC'};">${formatNum(doc.invoiceTotals.remainingBalance)} ${escapeHtml(currency)}</span>
      </div>
    </div>`
    : '';

  const summariesHTML =
    !doc.invoiceTotals && summaries.length > 0
      ? `
    <div style="margin-top: 14px; display: flex; justify-content: flex-start; gap: 8px; flex-wrap: wrap; break-inside: avoid; page-break-inside: avoid;">
      ${summaries
        .map(s => {
          const palette = getSummaryColors(s.color);
          return `
        <div style="flex: 1 1 110px; background-color: ${palette.bg}; padding: 8px 12px; border-radius: 10px; text-align: center;">
          <div style="font-size: 7.8pt; color: #4B5870; font-weight: 600;">${escapeHtml(s.label)}</div>
          <div style="font-size: 11pt; font-weight: 700; color: ${palette.value}; font-variant-numeric: tabular-nums; margin-top: 2px;">${escapeHtml(s.value)}</div>
        </div>`;
        })
        .join('')}
    </div>`
      : '';

  return `
    <div style="font-family: 'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif; direction: rtl; text-align: right; color: #162033; background-color: #FFFFFF; width: 100%; box-sizing: border-box;">
      <!-- Header -->
      <div style="background-color: #E7F4FA; border-radius: 14px; padding: ${paperSize === 'A5' ? '12px 14px' : '16px 20px'}; margin-bottom: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
          <div style="min-width: 0; flex: 1;">
            <div style="font-size: ${paperSize === 'A5' ? '13.5pt' : '16pt'}; font-weight: 700; color: #0D5473; line-height: 1.25;">${escapeHtml(doc.businessName || 'المنشأة التجارية')}</div>
            ${doc.businessSubtitle ? `<div style="font-size: 8.2pt; color: #4B5870; margin-top: 2px;">${escapeHtml(doc.businessSubtitle)}</div>` : ''}
            ${contactParts.length > 0 ? `<div style="font-size: 7.8pt; color: #6E7E96; margin-top: 3px;">${escapeHtml(contactParts.join(' • '))}</div>` : ''}
          </div>
          <div style="text-align: left; flex-shrink: 0;">
            <div style="background-color: #2596C4; color: #FFFFFF; padding: 5px 12px; border-radius: 10px; font-size: 9pt; font-weight: 700; display: inline-block; white-space: nowrap;">${escapeHtml(doc.title)}</div>
            ${doc.invoiceNumber ? `<div style="font-size: 8pt; color: #162033; font-weight: 600; margin-top: 5px; font-variant-numeric: tabular-nums;">رقم: ${escapeHtml(doc.invoiceNumber)}</div>` : ''}
            <div style="font-size: 7.8pt; color: #4B5870; margin-top: 2px; font-variant-numeric: tabular-nums;">التاريخ: ${escapeHtml(doc.date)}</div>
          </div>
        </div>
      </div>

      ${
        doc.customerName || doc.dateRangeText || doc.customerPhone || doc.customerAddress
          ? `
      <!-- Customer Block -->
      <div style="background-color: #F4F7FC; border-radius: 12px; padding: 9px 12px; margin-bottom: 10px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; font-size: 8.5pt;">
        <div>
          ${doc.customerName ? `<div style="color: #162033; font-weight: 700;"><span style="color: #6E7E96; font-weight: 500;">العميل: </span>${escapeHtml(doc.customerName)}</div>` : ''}
          ${
            doc.customerPhone || doc.customerAddress || doc.customerAccountNote
              ? `<div style="font-size: 7.8pt; color: #4B5870; margin-top: 2px;">${escapeHtml([doc.customerPhone, doc.customerAddress, doc.customerAccountNote].filter(Boolean).join(' · '))}</div>`
              : ''
          }
        </div>
        ${doc.dateRangeText ? `<div style="font-size: 8pt; color: #4B5870; font-variant-numeric: tabular-nums;">${escapeHtml(doc.dateRangeText)}</div>` : ''}
      </div>`
          : ''
      }

      ${
        !doc.invoiceTotals && doc.openingBalance !== undefined
          ? `
      <div style="margin-bottom: 10px; padding: 7px 12px; background-color: #F2EBF7; border-radius: 10px; display: flex; justify-content: space-between; font-size: 8.3pt; color: #4A2766;">
        <span>رصيد سابق / افتتاحي قبل الفترة</span>
        <strong style="font-variant-numeric: tabular-nums;">${formatNum(doc.openingBalance)} ${escapeHtml(currency)}</strong>
      </div>`
          : ''
      }

      <!-- Data Table -->
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${isInvoice ? '7.5pt' : '8.3pt'};">
        <thead style="display: table-header-group;">
          <tr>${headersHTML}</tr>
        </thead>
        <tbody>
          ${rowsHTML}
        </tbody>
      </table>

      ${invoiceTotalsHTML}
      ${summariesHTML}

      ${
        doc.footerNote
          ? `<div style="margin-top: 12px; padding: 8px 10px; background-color: #F4F7FC; border-radius: 8px; font-size: 7.6pt; color: #4B5870; text-align: center; line-height: 1.5; break-inside: avoid;">${escapeHtml(doc.footerNote)}</div>`
          : ''
      }

      <!-- Signatures -->
      <div style="margin-top: 18px; display: flex; justify-content: space-between; font-size: 8pt; color: #4B5870; padding: 0 12px; break-inside: avoid;">
        <div style="text-align: center;">
          <div style="font-weight: 600;">${escapeHtml(signLeft)}</div>
          <div style="margin-top: 18px; color: #A0AEC0;">........................</div>
        </div>
        <div style="text-align: center;">
          <div style="font-weight: 600;">${escapeHtml(signRight)}</div>
          <div style="margin-top: 18px; color: #A0AEC0;">........................</div>
        </div>
      </div>
    </div>`;
}

// Generate self-contained, pristine HTML for iframe printing
export function generatePrintHTML(doc: PrintDocumentData, paperSize: PaperSize = 'A5'): string {
  const isA5 = paperSize === 'A5';
  const widthMm = isA5 ? '148mm' : '210mm';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(doc.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet" crossorigin="anonymous">
  <style>
    @page {
      size: ${paperSize} portrait;
      margin: 7mm 6mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      font-family: 'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif;
      color: #162033;
      background: #FFFFFF;
      direction: rtl;
      text-align: right;
      width: 100%;
    }
    body {
      max-width: ${widthMm};
      margin: 0 auto;
      padding: 3mm;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    @media print {
      body {
        max-width: none;
        width: 100%;
        padding: 0;
        margin: 0;
      }
    }
  </style>
</head>
<body>
  ${buildDocumentInnerHTML(doc, paperSize)}
</body>
</html>`;
}

// Print via hidden isolated iframe
export async function printViaIsolatedIframe(doc: PrintDocumentData, paperSize: PaperSize = 'A5'): Promise<void> {
  const htmlContent = generatePrintHTML(doc, paperSize);

  return new Promise((resolve, reject) => {
    const oldIframe = document.getElementById('ledger-print-iframe');
    if (oldIframe) oldIframe.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'ledger-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.top = '0';
    iframe.style.left = '0';
    iframe.style.width = paperSize === 'A5' ? '148mm' : '210mm';
    iframe.style.height = paperSize === 'A5' ? '210mm' : '297mm';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.zIndex = '-1';
    iframe.style.border = '0';

    let hasTriggered = false;
    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    };

    const triggerPrint = async () => {
      if (hasTriggered) return;
      hasTriggered = true;

      try {
        const iframeWin = iframe.contentWindow;
        const iframeDoc = iframeWin?.document;
        if (!iframeWin || !iframeDoc) {
          cleanup();
          reject(new Error('تعذر الوصول إلى إطار الطباعة.'));
          return;
        }

        if (iframeDoc.fonts && iframeDoc.fonts.ready) {
          await Promise.race([iframeDoc.fonts.ready, new Promise(r => setTimeout(r, 1800))]);
        }

        await new Promise<void>(r => {
          iframeWin.requestAnimationFrame(() => iframeWin.requestAnimationFrame(() => r()));
        });

        iframeWin.onafterprint = cleanup;
        // Fallback cleanup in case the browser doesn't emit afterprint
        setTimeout(cleanup, 60000);

        iframeWin.focus();
        iframeWin.print();
        resolve();
      } catch (e) {
        console.error('Print trigger failed:', e);
        cleanup();
        reject(e);
      }
    };

    iframe.onload = () => {
      void triggerPrint();
    };

    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentWindow?.document;
    if (!iframeDoc) {
      cleanup();
      reject(new Error('تعذر تهيئة مستند الطباعة.'));
      return;
    }

    iframeDoc.open();
    iframeDoc.write(htmlContent);
    iframeDoc.close();

    // Safety fallback if onload doesn't fire after document.write in some browsers
    setTimeout(() => {
      void triggerPrint();
    }, 2500);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(parts[1]);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

/**
 * Render and capture high-resolution A5/A4 PNG using html-to-image (pixelRatio: 3).
 * Preserves native Arabic ligatures & connected letters, IBM Plex Sans Arabic typography,
 * and ensures zero buttons or UI menus appear in the exported image (even on mobile).
 */
export async function captureDocumentAsPNG(
  doc: PrintDocumentData,
  _fileName: string,
  paperSize: PaperSize = 'A5'
): Promise<{ blob: Blob; dataUrl: string }> {
  const captureWidth = paperSize === 'A5' ? 560 : 794;

  // Hidden behind app canvas at full opacity so browsers rasterize fonts & Arabic ligatures cleanly
  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.top = '0';
  wrapper.style.left = '0';
  wrapper.style.width = `${captureWidth}px`;
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zIndex = '-9999';
  wrapper.style.backgroundColor = '#FFFFFF';
  wrapper.style.direction = 'rtl';

  const node = document.createElement('div');
  node.style.width = `${captureWidth}px`;
  node.style.padding = '24px';
  node.style.boxSizing = 'border-box';
  node.style.backgroundColor = '#FFFFFF';
  node.style.fontFamily = "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif";
  node.style.direction = 'rtl';
  node.innerHTML = buildDocumentInnerHTML(doc, paperSize);

  wrapper.appendChild(node);
  document.body.appendChild(wrapper);

  try {
    // Wait strictly for fonts to load so Arabic glyphs render with IBM Plex Sans Arabic
    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>(resolve => setTimeout(resolve, 2000)),
      ]);
    }
    await new Promise<void>(resolve => setTimeout(resolve, 150));

    const dataUrl = await toPng(node, {
      pixelRatio: 3,
      backgroundColor: '#FFFFFF',
      cacheBust: true,
      skipAutoScale: true,
      width: captureWidth,
      height: node.scrollHeight,
      style: {
        margin: '0',
        transform: 'none',
      },
    });

    const blob = dataUrlToBlob(dataUrl);
    return { blob, dataUrl };
  } finally {
    wrapper.remove();
  }
}

// Helper to trigger download of file
export function triggerFileDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
