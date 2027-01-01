import ExcelJS from 'exceljs';
import { Operation, Customer, Collection, Expense, SupplierInvoice } from '../types/index.ts';
import { formatDateDMY, toISODateString } from './calculations.ts';

const FONT_NAME = 'IBM Plex Sans Arabic';
const COLOR_BLUE = 'FF2596C4';
const COLOR_BLUE_SOFT = 'FFE7F4FA';
const COLOR_PURPLE = 'FF7C4BA0';
const COLOR_PURPLE_SOFT = 'FFF2EBF7';
const COLOR_GREEN_SOFT = 'FFE8F6EE';
const COLOR_RED_SOFT = 'FFFCEEEF';
const COLOR_ALT_ROW = 'FFF4F7FC';
const COLOR_WHITE = 'FFFFFFFF';
const COLOR_INK = 'FF162033';
const COLOR_MUTED = 'FF5B6B84';
const COLOR_TOTAL_BG = 'FFEAF1FA';

const THIN_SOFT_BOTTOM = {
  bottom: { style: 'thin' as const, color: { argb: 'FFE5EBF3' } },
};

function downloadBuffer(buffer: ArrayBuffer, fileName: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function autoFitColumns(ws: ExcelJS.Worksheet, minWidth = 10, maxWidth = 42) {
  ws.columns.forEach(col => {
    let maxLen = minWidth;
    if (col.eachCell) {
      col.eachCell({ includeEmpty: false }, cell => {
        const val = cell.value;
        let text = '';
        if (val && typeof val === 'object' && 'formula' in val) {
          text = '000,000.00';
        } else if (val !== null && val !== undefined) {
          text = String(val);
        }
        // Account for Arabic glyph width
        const len = text.length * 1.25 + 4;
        if (len > maxLen) maxLen = len;
      });
    }
    col.width = Math.min(Math.max(Math.ceil(maxLen), minWidth), maxWidth);
  });
}

function applyA5PrintSetup(ws: ExcelJS.Worksheet) {
  ws.pageSetup = {
    paperSize: 11 as ExcelJS.PaperSize, // A5
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: {
      left: 0.25,
      right: 0.25,
      top: 0.35,
      bottom: 0.35,
      header: 0.2,
      footer: 0.2,
    },
  };
}

function buildSalesSheet(
  wb: ExcelJS.Workbook,
  operations: Operation[],
  businessName: string,
  subtitle: string,
  currency: string,
  sheetName = 'أعمال المبيع'
) {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4 }],
  });

  // Row 1: Colored Title
  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'أعمال المبيع';
  titleCell.font = { name: FONT_NAME, size: 16, bold: true, color: { argb: COLOR_WHITE } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 34;

  // Row 2: Subtitle
  ws.mergeCells('A2:I2');
  const subCell = ws.getCell('A2');
  subCell.value = `${businessName}  •  ${subtitle}  •  العملة: ${currency}`;
  subCell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_INK } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE_SOFT } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 22;

  // Row 3: Spacer
  ws.getRow(3).height = 8;

  // Row 4: Colored Header Row (EXACT order matching invoice spec + type)
  const headers = ['التاريخ', 'عربية', 'اسم الفرد', 'البيان', 'ملاحظات', 'العدد', 'السعر', 'الناتج', 'النوع'];
  const headerRow = ws.getRow(4);
  headerRow.values = headers;
  headerRow.height = 28;
  headerRow.eachCell(cell => {
    cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PURPLE } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  // Data Rows
  const startRow = 5;
  operations.forEach((op, idx) => {
    const row = ws.addRow([
      formatDateDMY(op.date),
      op.cartVehicle || '',
      op.customerName,
      op.description,
      op.notes || '',
      Number(op.quantity) || 0,
      Number(op.price) || 0,
      Number(op.total) || 0,
      op.type === 'credit' ? 'آجل' : 'نقدي',
    ]);
    row.height = 22;
    const isAlt = idx % 2 === 1;
    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_INK } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? COLOR_ALT_ROW : COLOR_WHITE },
      };
      cell.border = THIN_SOFT_BOTTOM;
      if (colNum === 6) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum === 7 || colNum === 8) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        if (colNum === 8) {
          cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0D5473' } };
        }
      } else if (colNum === 1 || colNum === 9) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
      }
    });
  });

  // Totals row with real SUM formulas
  const endRow = Math.max(startRow + operations.length - 1, startRow);
  if (operations.length > 0) {
    const totalRow = ws.addRow([
      'الإجمالي',
      '',
      '',
      '',
      '',
      { formula: `SUM(F${startRow}:F${endRow})` },
      '',
      { formula: `SUM(H${startRow}:H${endRow})` },
      `${operations.length} عملية`,
    ]);
    totalRow.height = 26;
    totalRow.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR_INK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TOTAL_BG } };
      if (colNum === 6) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum === 8) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.font = { name: FONT_NAME, size: 12, bold: true, color: { argb: 'FF0D5473' } };
      } else {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      }
    });
  } else {
    const emptyRow = ws.addRow(['لا توجد عمليات مبيع مسجلة لهذا التاريخ']);
    ws.mergeCells(`A${startRow}:I${startRow}`);
    emptyRow.getCell(1).font = { name: FONT_NAME, size: 10, color: { argb: COLOR_MUTED } };
    emptyRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    emptyRow.height = 28;
  }

  autoFitColumns(ws, 10, 34);
  ws.getColumn(4).width = Math.max(ws.getColumn(4).width || 22, 24);
  ws.getColumn(5).width = Math.max(ws.getColumn(5).width || 16, 18);
  applyA5PrintSetup(ws);
}

/**
 * Export Daily Sales ("أعمال المبيع") as a beautifully styled RTL ExcelJS workbook.
 */
export async function exportDailySalesExcel(
  operations: Operation[],
  businessName: string,
  selectedDate: string,
  currency: string
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = businessName;
  wb.created = new Date();
  buildSalesSheet(
    wb,
    operations,
    businessName,
    `تاريخ اليومية: ${formatDateDMY(selectedDate)}`,
    currency,
    'أعمال المبيع'
  );
  const buffer = await wb.xlsx.writeBuffer();
  downloadBuffer(buffer as ArrayBuffer, `أعمال_المبيع_${selectedDate}.xlsx`);
}

/**
 * Export a styled multi-sheet RTL ExcelJS workbook containing all business records.
 */
export async function exportFullWorkbookExcel(params: {
  businessName: string;
  currency: string;
  operations: Operation[];
  customers: Customer[];
  collections: Collection[];
  expenses: Expense[];
  invoices: SupplierInvoice[];
}) {
  const { businessName, currency, operations, customers, collections, expenses, invoices } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = businessName;
  wb.created = new Date();

  const today = toISODateString(new Date());

  // 1. أعمال المبيع
  buildSalesSheet(wb, operations, businessName, `تقرير شامل حتى ${formatDateDMY(today)}`, currency, 'أعمال المبيع');

  // Helper for additional styled RTL sheets
  const addStyledSheet = (
    name: string,
    title: string,
    headerColor: string,
    titleSoftBg: string,
    headers: string[],
    rows: Array<Array<string | number>>,
    sumCols: number[] = []
  ) => {
    const ws = wb.addWorksheet(name, {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
    });
    const lastColLetter = String.fromCharCode(64 + headers.length);

    ws.mergeCells(`A1:${lastColLetter}1`);
    const t = ws.getCell('A1');
    t.value = `${title} — ${businessName}`;
    t.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: COLOR_WHITE } };
    t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerColor } };
    t.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 30;

    ws.getRow(2).height = 8;

    const hr = ws.getRow(3);
    hr.values = headers;
    hr.height = 26;
    hr.eachCell(cell => {
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_INK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: titleSoftBg } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    const startRow = 4;
    rows.forEach((r, idx) => {
      const er = ws.addRow(r);
      er.height = 22;
      er.eachCell((cell, colNum) => {
        cell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_INK } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: idx % 2 === 1 ? COLOR_ALT_ROW : COLOR_WHITE },
        };
        cell.border = THIN_SOFT_BOTTOM;
        if (typeof r[colNum - 1] === 'number') {
          cell.numFmt = '#,##0.00';
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else {
          cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
        }
      });
    });

    if (rows.length > 0 && sumCols.length > 0) {
      const endRow = startRow + rows.length - 1;
      const totVals: Array<string | { formula: string }> = headers.map((_, idx) => {
        const colNum = idx + 1;
        if (colNum === 1) return 'الإجمالي';
        if (sumCols.includes(colNum)) {
          const letter = String.fromCharCode(64 + colNum);
          return { formula: `SUM(${letter}${startRow}:${letter}${endRow})` };
        }
        return '';
      });
      const tr = ws.addRow(totVals);
      tr.height = 25;
      tr.eachCell((cell, colNum) => {
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_INK } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TOTAL_BG } };
        if (sumCols.includes(colNum)) {
          cell.numFmt = '#,##0.00';
        }
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });
    }

    autoFitColumns(ws, 12, 36);
    applyA5PrintSetup(ws);
  };

  // 2. العملاء
  addStyledSheet(
    'العملاء',
    'سجل العملاء والحسابات',
    COLOR_PURPLE,
    COLOR_PURPLE_SOFT,
    ['اسم العميل', 'الهاتف', 'العنوان', 'الرصيد الافتتاحي', 'الرصيد الحالي', 'الحالة'],
    customers.map(c => [
      c.name,
      c.phone || '',
      c.address || '',
      Number(c.initialBalance) || 0,
      Number(c.currentBalance) || 0,
      c.status === 'suspended' ? 'موقوف' : 'نشط',
    ]),
    [4, 5]
  );

  // 3. التحصيلات
  addStyledSheet(
    'التحصيلات',
    'سجل التحصيلات النقدية',
    'FF16834D',
    COLOR_GREEN_SOFT,
    ['رقم السند', 'العميل', 'المبلغ', 'التاريخ', 'الوقت', 'ملاحظات'],
    collections.map(c => [
      c.receiptNumber || '',
      c.customerName,
      Number(c.amount) || 0,
      formatDateDMY(c.date),
      c.time || '',
      c.notes || '',
    ]),
    [3]
  );

  // 4. المصاريف
  addStyledSheet(
    'المصاريف',
    'سجل المصاريف اليومية',
    'FFC43D4B',
    COLOR_RED_SOFT,
    ['بند المصروف', 'المبلغ', 'التاريخ', 'ملاحظات'],
    expenses.map(e => [e.category, Number(e.amount) || 0, formatDateDMY(e.date), e.notes || '']),
    [2]
  );

  // 5. فواتير الموردين
  addStyledSheet(
    'فواتير الموردين',
    'سجل فواتير الموردين المسددة',
    COLOR_PURPLE,
    COLOR_PURPLE_SOFT,
    ['رقم الفاتورة', 'المورد', 'إجمالي الفاتورة', 'المبلغ المدفوع', 'التاريخ', 'ملاحظات'],
    invoices.map(i => [
      i.invoiceNumber || '',
      i.supplierName,
      Number(i.amount) || 0,
      i.paidAmount !== undefined && i.paidAmount !== null ? Number(i.paidAmount) : Number(i.amount) || 0,
      formatDateDMY(i.date),
      i.notes || '',
    ]),
    [3, 4]
  );

  const buffer = await wb.xlsx.writeBuffer();
  downloadBuffer(buffer as ArrayBuffer, `دفتر_المبيعات_والحسابات_${today}.xlsx`);
}

/**
 * Export a customer statement as a styled RTL ExcelJS file.
 */
export async function exportCustomerStatementExcel(params: {
  businessName: string;
  customerName: string;
  currency: string;
  openingBalance: number;
  closingBalance: number;
  items: Array<{ date: string; time?: string; description: string; debit: number; credit: number; balance: number }>;
}) {
  const { businessName, customerName, currency, openingBalance, closingBalance, items } = params;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('كشف الحساب', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4 }],
  });

  ws.mergeCells('A1:G1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `كشف حساب عميل — ${customerName}`;
  titleCell.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: COLOR_WHITE } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 32;

  ws.mergeCells('A2:G2');
  const subCell = ws.getCell('A2');
  subCell.value = `${businessName}  •  الرصيد الافتتاحي: ${openingBalance.toFixed(2)} ${currency}  •  الرصيد النهائي: ${closingBalance.toFixed(2)} ${currency}`;
  subCell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_INK } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE_SOFT } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 8;

  const hr = ws.getRow(4);
  hr.values = ['م', 'التاريخ', 'الوقت', 'البيان والتفاصيل', 'مدين (سحب)', 'دائن (سداد)', 'الرصيد'];
  hr.height = 26;
  hr.eachCell(cell => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PURPLE } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const startRow = 5;
  items.forEach((item, idx) => {
    const r = ws.addRow([
      idx + 1,
      formatDateDMY(item.date),
      item.time || '',
      item.description,
      Number(item.debit) || 0,
      Number(item.credit) || 0,
      Number(item.balance) || 0,
    ]);
    r.height = 22;
    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_INK } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx % 2 === 1 ? COLOR_ALT_ROW : COLOR_WHITE },
      };
      cell.border = THIN_SOFT_BOTTOM;
      if (colNum >= 5) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum <= 3) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
      }
    });
  });

  if (items.length > 0) {
    const endRow = startRow + items.length - 1;
    const tot = ws.addRow([
      '',
      '',
      '',
      'الإجمالي',
      { formula: `SUM(E${startRow}:E${endRow})` },
      { formula: `SUM(F${startRow}:F${endRow})` },
      closingBalance,
    ]);
    tot.height = 26;
    tot.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR_INK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TOTAL_BG } };
      if (colNum >= 5) cell.numFmt = '#,##0.00';
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
  }

  autoFitColumns(ws, 10, 36);
  applyA5PrintSetup(ws);
  const buffer = await wb.xlsx.writeBuffer();
  downloadBuffer(buffer as ArrayBuffer, `كشف_حساب_${customerName.replace(/\s+/g, '_')}.xlsx`);
}

export async function exportCustomersListExcel(params: {
  businessName: string;
  currency: string;
  customers: Customer[];
}) {
  const { businessName, currency, customers } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = businessName;
  const ws = wb.addWorksheet('العملاء', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4 }],
  });

  ws.mergeCells('A1:I1');
  const title = ws.getCell('A1');
  title.value = `سجل العملاء المعتمد - ${businessName}`;
  title.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: COLOR_WHITE } };
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PURPLE } };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 34;

  ws.mergeCells('A2:I2');
  const sub = ws.getCell('A2');
  sub.value = `تاريخ التصدير: ${formatDateDMY(new Date())}  •  العملة: ${currency}`;
  sub.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_MUTED } };
  sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PURPLE_SOFT } };
  sub.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 8;

  const headers = [
    'م',
    'الاسم',
    'رقم الهاتف',
    'العنوان',
    'الرصيد الافتتاحي',
    'الرصيد الحالي',
    'اسم المستخدم',
    'الحالة',
    'ملاحظات',
  ];
  const headerRow = ws.addRow(headers);
  headerRow.height = 26;
  headerRow.eachCell(cell => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  const startRow = headerRow.number + 1;
  customers.forEach((c, idx) => {
    const r = ws.addRow([
      idx + 1,
      c.name,
      c.phone || '-',
      c.address || '-',
      Number(c.initialBalance) || 0,
      Number(c.currentBalance) || 0,
      c.username || '-',
      c.status === 'active' ? 'نشط' : 'موقوف',
      c.notes || '',
    ]);
    r.height = 22;
    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_INK } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx % 2 === 1 ? COLOR_ALT_ROW : COLOR_WHITE },
      };
      cell.border = THIN_SOFT_BOTTOM;
      if (colNum === 5 || colNum === 6) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum === 1 || colNum === 3 || colNum === 7 || colNum === 8) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
      }
    });
  });

  if (customers.length > 0) {
    const endRow = startRow + customers.length - 1;
    const tot = ws.addRow([
      '',
      'الإجمالي',
      '',
      '',
      { formula: `SUM(E${startRow}:E${endRow})` },
      { formula: `SUM(F${startRow}:F${endRow})` },
      '',
      '',
      '',
    ]);
    tot.height = 26;
    tot.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR_INK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TOTAL_BG } };
      if (colNum === 5 || colNum === 6) cell.numFmt = '#,##0.00';
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
  }

  autoFitColumns(ws, 10, 36);
  applyA5PrintSetup(ws);
  const buffer = await wb.xlsx.writeBuffer();
  downloadBuffer(buffer as ArrayBuffer, `سجل_العملاء_${toISODateString(new Date())}.xlsx`);
}

