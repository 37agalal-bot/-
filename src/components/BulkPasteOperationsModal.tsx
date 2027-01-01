import React, { useMemo, useState } from 'react';
import {
  ClipboardPaste,
  Trash2,
  AlertCircle,
  CheckCircle2,
  UserPlus,
  CreditCard,
  Banknote,
  Eraser,
  Layers,
  X,
} from 'lucide-react';
import { Customer, Operation, OperationType, User } from '../types/index.ts';
import {
  calculateOperationTotal,
  formatCurrency,
  formatNumber,
} from '../utils/calculations.ts';
import { Button } from './ui/DesignSystem.tsx';

export type PasteFormatMode = 'auto' | 'short' | 'full';

export interface ParsedBulkOperationRow {
  tempId: string;
  rowNumber: number;
  cartVehicle: string;
  customerName: string;
  matchedCustomerId?: string;
  customerMatchStatus: 'existing' | 'new' | 'suspended';
  description: string;
  notes: string;
  quantity: number;
  price: number;
  total: number;
  type: OperationType;
  valid: boolean;
  error?: string;
}

const ARABIC_DIGITS_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function normalizeArabicName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function parseLocalizedNumber(raw: string | undefined): number {
  if (!raw) return NaN;
  const converted = raw
    .trim()
    .replace(/[٠-٩۰-۹]/g, ch => ARABIC_DIGITS_MAP[ch] ?? ch)
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .replace(/[,\s]/g, '')
    .replace(/[^\d.-]/g, '');
  if (!converted || converted === '-' || converted === '.') return NaN;
  const num = Number(converted);
  return Number.isFinite(num) ? num : NaN;
}

function detectOperationType(raw: string | undefined, fallback: OperationType): OperationType {
  if (!raw) return fallback;
  const normalized = normalizeArabicName(raw);
  if (
    normalized.includes('نقد') ||
    normalized.includes('كاش') ||
    normalized === 'cash'
  ) {
    return 'cash';
  }
  if (
    normalized.includes('اجل') ||
    normalized.includes('دين') ||
    normalized === 'credit'
  ) {
    return 'credit';
  }
  return fallback;
}

function detectDelimiter(lines: string[]): '\t' | '|' | ';' | ',' {
  const sample = lines.slice(0, 10).join('\n');
  if (sample.includes('\t')) return '\t';
  if (sample.includes('|')) return '|';
  if (sample.includes(';')) return ';';
  return ',';
}

function looksLikeHeaderRow(cells: string[]): boolean {
  const joined = normalizeArabicName(cells.join(' '));
  const hasNameHeader =
    joined.includes('الاسم') ||
    joined.includes('العميل') ||
    joined.includes('اسم الفرد');
  const hasQtyOrPriceHeader =
    joined.includes('العدد') ||
    joined.includes('الكميه') ||
    joined.includes('السعر');
  return hasNameHeader && hasQtyOrPriceHeader;
}

export function parseBulkOperationsText(
  rawText: string,
  options: {
    customers: Customer[];
    startRowNumber: number;
    defaultVehicle: string;
    defaultType: OperationType;
    formatMode: PasteFormatMode;
  }
): { rows: ParsedBulkOperationRow[]; headerSkipped: boolean } {
  const rawLines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(line => line.trimEnd())
    .filter(line => line.trim().length > 0);

  if (rawLines.length === 0) {
    return { rows: [], headerSkipped: false };
  }

  const delimiter = detectDelimiter(rawLines);
  const customerIndex = new Map<string, Customer>();
  for (const c of options.customers) {
    customerIndex.set(normalizeArabicName(c.name), c);
  }

  let headerSkipped = false;
  let dataLines = rawLines;
  const firstCells = rawLines[0].split(delimiter).map(c => c.trim());
  if (looksLikeHeaderRow(firstCells)) {
    headerSkipped = true;
    dataLines = rawLines.slice(1);
  }

  const rows: ParsedBulkOperationRow[] = dataLines.map((line, index) => {
    const cells = line.split(delimiter).map(c => c.trim());
    let cartVehicle = options.defaultVehicle || 'سيارة 1';
    let customerName = '';
    let description = '';
    let notes = '';
    let qtyRaw = '';
    let priceRaw = '';
    let typeRaw = '';

    const mode = options.formatMode;
    if (mode === 'short' || (mode === 'auto' && cells.length <= 4)) {
      // Short layout: Customer | Description | Qty | Price [| Type]
      customerName = cells[0] || '';
      description = cells[1] || '';
      qtyRaw = cells[2] || '';
      priceRaw = cells[3] || '';
      typeRaw = cells[4] || '';
    } else if (mode === 'full' || mode === 'auto') {
      if (cells.length === 5) {
        // Check if 5th col is payment type (Customer | Desc | Qty | Price | Type)
        // vs vehicle first (Vehicle | Customer | Desc | Qty | Price)
        const fifthNorm = normalizeArabicName(cells[4] || '');
        const fifthIsType =
          fifthNorm.includes('نقد') ||
          fifthNorm.includes('كاش') ||
          fifthNorm.includes('اجل') ||
          fifthNorm === 'cash' ||
          fifthNorm === 'credit';
        if (fifthIsType && Number.isFinite(parseLocalizedNumber(cells[2]))) {
          customerName = cells[0] || '';
          description = cells[1] || '';
          qtyRaw = cells[2] || '';
          priceRaw = cells[3] || '';
          typeRaw = cells[4] || '';
        } else {
          cartVehicle = cells[0] || options.defaultVehicle || 'سيارة 1';
          customerName = cells[1] || '';
          description = cells[2] || '';
          qtyRaw = cells[3] || '';
          priceRaw = cells[4] || '';
        }
      } else if (cells.length === 6) {
        // Vehicle | Customer | Desc | Notes | Qty | Price
        cartVehicle = cells[0] || options.defaultVehicle || 'سيارة 1';
        customerName = cells[1] || '';
        description = cells[2] || '';
        notes = cells[3] || '';
        qtyRaw = cells[4] || '';
        priceRaw = cells[5] || '';
      } else {
        // 7+ cols: Vehicle | Customer | Desc | Notes | Qty | Price | Type
        cartVehicle = cells[0] || options.defaultVehicle || 'سيارة 1';
        customerName = cells[1] || '';
        description = cells[2] || '';
        notes = cells[3] || '';
        qtyRaw = cells[4] || '';
        priceRaw = cells[5] || '';
        typeRaw = cells[6] || '';
      }
    }

    const quantity = parseLocalizedNumber(qtyRaw);
    const price = parseLocalizedNumber(priceRaw);
    const type = detectOperationType(typeRaw, options.defaultType);

    const matchedCustomer = customerName
      ? customerIndex.get(normalizeArabicName(customerName))
      : undefined;

    const customerMatchStatus: ParsedBulkOperationRow['customerMatchStatus'] = matchedCustomer
      ? matchedCustomer.status === 'suspended'
        ? 'suspended'
        : 'existing'
      : 'new';

    let error: string | undefined;
    if (!customerName) {
      error = 'اسم العميل مفقود';
    } else if (customerMatchStatus === 'suspended') {
      error = 'حساب العميل موقوف';
    } else if (!description) {
      error = 'البيان أو الصنف مفقود';
    } else if (!Number.isFinite(quantity) || quantity <= 0) {
      error = 'العدد غير صالح';
    } else if (!Number.isFinite(price) || price < 0) {
      error = 'السعر غير صالح';
    }

    const total =
      !error && Number.isFinite(quantity) && Number.isFinite(price)
        ? calculateOperationTotal(quantity, price)
        : 0;

    return {
      tempId: `bulk_row_${index}`,
      rowNumber: options.startRowNumber + index,
      cartVehicle: cartVehicle.trim() || 'سيارة 1',
      customerName: matchedCustomer ? matchedCustomer.name : customerName.trim(),
      matchedCustomerId: matchedCustomer?.id,
      customerMatchStatus,
      description: description.trim(),
      notes: notes.trim(),
      quantity: Number.isFinite(quantity) ? quantity : 0,
      price: Number.isFinite(price) ? price : 0,
      total,
      type,
      valid: !error,
      error,
    };
  });

  return { rows, headerSkipped };
}

interface BulkPasteOperationsPanelProps {
  customers: Customer[];
  vehicleOptions: string[];
  startRowNumber: number;
  selectedDate: string;
  currency: string;
  currentUser: User | null;
  onSaveBatch: (newOperations: Operation[], newCustomers: Customer[]) => Promise<void>;
  onCancel: () => void;
  onSuccessClose: () => void;
}

export const BulkPasteOperationsPanel: React.FC<BulkPasteOperationsPanelProps> = ({
  customers,
  vehicleOptions,
  startRowNumber,
  selectedDate,
  currency,
  currentUser,
  onSaveBatch,
  onCancel,
  onSuccessClose,
}) => {
  const [rawText, setRawText] = useState('');
  const [formatMode, setFormatMode] = useState<PasteFormatMode>('auto');
  const [defaultVehicle, setDefaultVehicle] = useState(vehicleOptions[0] || 'سيارة 1');
  const [defaultType, setDefaultType] = useState<OperationType>('credit');
  const [autoCreateCustomers, setAutoCreateCustomers] = useState(true);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const parsed = useMemo(
    () =>
      parseBulkOperationsText(rawText, {
        customers,
        startRowNumber,
        defaultVehicle,
        defaultType,
        formatMode,
      }),
    [rawText, customers, startRowNumber, defaultVehicle, defaultType, formatMode]
  );

  const visibleRows = useMemo(
    () => parsed.rows.filter(row => !excludedIds.includes(row.tempId)),
    [parsed.rows, excludedIds]
  );

  const readyRows = useMemo(
    () =>
      visibleRows.filter(
        row =>
          row.valid &&
          (row.customerMatchStatus === 'existing' ||
            (row.customerMatchStatus === 'new' && autoCreateCustomers))
      ),
    [visibleRows, autoCreateCustomers]
  );

  const newCustomerNames = useMemo(() => {
    if (!autoCreateCustomers) return [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const row of readyRows) {
      if (row.customerMatchStatus === 'new') {
        const key = normalizeArabicName(row.customerName);
        if (!seen.has(key)) {
          seen.add(key);
          names.push(row.customerName);
        }
      }
    }
    return names;
  }, [readyRows, autoCreateCustomers]);

  const skippedCount = visibleRows.length - readyRows.length;
  const totalQty = readyRows.reduce((sum, r) => sum + r.quantity, 0);
  const totalAmount = readyRows.reduce((sum, r) => sum + r.total, 0);

  const handlePasteFromClipboard = async () => {
    setErrorMessage('');
    try {
      if (!navigator.clipboard?.readText) {
        setErrorMessage('المتصفح لا يدعم اللصق التلقائي. الصق النص داخل المربع مباشرة (Ctrl+V).');
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setErrorMessage('الحافظة فارغة. انسخ الصفوف من Excel أو WhatsApp أولاً.');
        return;
      }
      setRawText(prev => (prev.trim() ? `${prev.trimEnd()}\n${clipText}` : clipText));
      setExcludedIds([]);
    } catch {
      setErrorMessage('يرجى السماح بقراءة الحافظة أو اللصق مباشرة داخل المربع بالأسفل (Ctrl+V).');
    }
  };

  const handleConfirmSave = async () => {
    setErrorMessage('');
    if (readyRows.length === 0) {
      setErrorMessage('لا توجد صفوف صالحة للحفظ. تأكد من تنسيق البيانات أو تفعيل إنشاء العملاء الجدد.');
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const stamp = Date.now();

    const newCustomersToCreate: Customer[] = [];
    const newCustomerMap = new Map<string, Customer>();

    newCustomerNames.forEach((name, idx) => {
      const cust: Customer = {
        id: `cust_${stamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        phone: '',
        initialBalance: 0,
        currentBalance: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        status: 'active',
      };
      newCustomersToCreate.push(cust);
      newCustomerMap.set(normalizeArabicName(name), cust);
    });

    const newOperationsToCreate: Operation[] = readyRows.map((row, idx) => {
      const matchedNew =
        row.customerMatchStatus === 'new'
          ? newCustomerMap.get(normalizeArabicName(row.customerName))
          : undefined;
      return {
        id: `op_${stamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        rowNumber: startRowNumber + idx,
        cartVehicle: row.cartVehicle,
        customerId: row.matchedCustomerId || matchedNew?.id || '',
        customerName: row.customerName,
        description: row.description,
        notes: row.notes,
        quantity: row.quantity,
        price: row.price,
        total: row.total,
        type: row.type,
        date: selectedDate,
        time: timeStr,
        createdAt: nowIso,
        createdByUserId: currentUser?.id || 'usr_admin',
        createdByUserName: currentUser?.name || 'المشرف',
      };
    });

    setIsSaving(true);
    try {
      await onSaveBatch(newOperationsToCreate, newCustomersToCreate);
      onSuccessClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'حدث خطأ أثناء حفظ البيانات الجماعية.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 text-right">
      {errorMessage && (
        <div className="p-3 rounded-xl bg-[#FCEEEF] text-[#89212C] text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Default Options Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">نوع العملية الافتراضي</label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#EEF2F8] rounded-xl">
            <button
              type="button"
              onClick={() => setDefaultType('credit')}
              className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-all ${
                defaultType === 'credit'
                  ? 'bg-[#FCEEEF] text-[#89212C]'
                  : 'text-[#4B5870]'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>آجل</span>
            </button>
            <button
              type="button"
              onClick={() => setDefaultType('cash')}
              className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-all ${
                defaultType === 'cash'
                  ? 'bg-[#E8F6EE] text-[#115332]'
                  : 'text-[#4B5870]'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>نقدي</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">العربية الافتراضية</label>
          <input
            type="text"
            list="bulk-vehicles-datalist"
            value={defaultVehicle}
            onChange={e => setDefaultVehicle(e.target.value)}
            placeholder="سيارة 1"
            className="surface-input w-full h-10 px-3 rounded-xl text-xs sm:text-sm font-medium"
          />
          <datalist id="bulk-vehicles-datalist">
            {vehicleOptions.map(v => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">ترتيب الأعمدة</label>
          <select
            value={formatMode}
            onChange={e => setFormatMode(e.target.value as PasteFormatMode)}
            className="surface-input w-full h-10 px-3 rounded-xl text-xs font-semibold cursor-pointer"
          >
            <option value="auto">تلقائي ذكي (Excel / نص)</option>
            <option value="short">مختصر: عميل | بيان | عدد | سعر</option>
            <option value="full">كامل: عربية | عميل | بيان | ملاحظات | عدد | سعر | نوع</option>
          </select>
        </div>
      </div>

      {/* Paste Box */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="bulk-paste-textarea" className="text-xs font-bold text-[#162033]">
            الصق البيانات هنا (من Excel أو Google Sheets أو WhatsApp)
          </label>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              icon={ClipboardPaste}
              onClick={handlePasteFromClipboard}
            >
              لصق من الحافظة
            </Button>
            {rawText && (
              <Button
                variant="ghost"
                size="sm"
                icon={Eraser}
                onClick={() => {
                  setRawText('');
                  setExcludedIds([]);
                  setErrorMessage('');
                }}
              >
                مسح
              </Button>
            )}
          </div>
        </div>

        <textarea
          id="bulk-paste-textarea"
          rows={5}
          value={rawText}
          onChange={e => {
            setRawText(e.target.value);
            if (excludedIds.length > 0) setExcludedIds([]);
          }}
          placeholder={`مثال مختصر (مفصول بـ Tab أو فاصلة):\nأحمد محمد\tطماطم\t10\t50\nمحمود علي\tبطاطس\t5\t40\tنقدي\n\nأو مثال كامل من Excel:\nسيارة 1\tأحمد محمد\tطماطم\tدرجة أولى\t10\t50\tآجل`}
          className="surface-input w-full p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed resize-y num-tabular"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#4B5870] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoCreateCustomers}
              onChange={e => setAutoCreateCustomers(e.target.checked)}
              className="w-4 h-4 accent-[#2596C4] rounded cursor-pointer"
            />
            <span>إنشاء العملاء الجدد غير المسجلين تلقائياً عند الحفظ</span>
          </label>
          {parsed.headerSkipped && (
            <span className="text-[11px] font-semibold text-[#0D5473] bg-[#E7F4FA] px-2.5 py-1 rounded-lg">
              تم تجاهل صف العناوين تلقائياً
            </span>
          )}
        </div>
      </div>

      {/* Live Preview */}
      {visibleRows.length > 0 && (
        <div className="space-y-3">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="bg-[#E8F6EE] text-[#115332] rounded-xl p-2.5 text-center">
              <span className="block text-[10px] opacity-80">صفوف جاهزة للحفظ</span>
              <span className="font-bold text-sm num-tabular">{readyRows.length}</span>
            </div>
            <div className="bg-[#E7F4FA] text-[#0D5473] rounded-xl p-2.5 text-center">
              <span className="block text-[10px] opacity-80">إجمالي الكميات</span>
              <span className="font-bold text-sm num-tabular">{formatNumber(totalQty)}</span>
            </div>
            <div className="bg-[#F2EBF7] text-[#4A2766] rounded-xl p-2.5 text-center">
              <span className="block text-[10px] opacity-80">إجمالي المبلغ</span>
              <span className="font-bold text-sm num-tabular">{formatCurrency(totalAmount, currency)}</span>
            </div>
            <div className={`rounded-xl p-2.5 text-center ${skippedCount > 0 ? 'bg-[#FCEEEF] text-[#89212C]' : 'bg-[#EEF2F8] text-[#4B5870]'}`}>
              <span className="block text-[10px] opacity-80">
                {newCustomerNames.length > 0 ? `عملاء جدد: ${newCustomerNames.length}` : 'صفوف متخطاة'}
              </span>
              <span className="font-bold text-sm num-tabular">{skippedCount}</span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-56 rounded-2xl bg-[#F8FAFD]">
            <table className="w-full text-right text-xs border-collapse">
              <thead className="sticky top-0 bg-[#F2EBF7] text-[#4A2766]">
                <tr>
                  <th className="py-2.5 px-2 text-center w-9">م</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">العربية</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">العميل</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">البيان</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">العدد</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">السعر</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">الناتج</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">الحالة</th>
                  <th className="py-2.5 px-2 w-9" />
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, idx) => {
                  const willCreateNew = row.customerMatchStatus === 'new' && autoCreateCustomers;
                  const isReady = row.valid && (row.customerMatchStatus === 'existing' || willCreateNew);
                  return (
                    <tr
                      key={row.tempId}
                      className={
                        !isReady
                          ? 'bg-[#FCEEEF]/60'
                          : idx % 2 === 1
                          ? 'bg-white'
                          : 'bg-[#F8FAFD]'
                      }
                    >
                      <td className="py-2 px-2 text-center num-tabular text-[#6E7E96] font-semibold">
                        {row.rowNumber}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-[#4B5870]">{row.cartVehicle}</td>
                      <td className="py-2 px-2 whitespace-nowrap font-semibold text-[#162033]">
                        {row.customerName || '—'}
                        {row.customerMatchStatus === 'new' && (
                          <span className="mr-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-[#0D5473] bg-[#E7F4FA] px-1.5 py-0.5 rounded-md">
                            <UserPlus className="w-2.5 h-2.5" />
                            جديد
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 max-w-[140px] truncate text-[#162033]">
                        {row.description || '—'}
                        {row.notes && <span className="text-[#6E7E96]"> · {row.notes}</span>}
                      </td>
                      <td className="py-2 px-2 text-center num-tabular font-semibold">
                        {row.quantity > 0 ? formatNumber(row.quantity) : '—'}
                      </td>
                      <td className="py-2 px-2 text-center num-tabular">
                        {row.valid ? formatNumber(row.price) : '—'}
                      </td>
                      <td className="py-2 px-2 text-center num-tabular font-bold text-[#0D5473] whitespace-nowrap">
                        {isReady ? formatNumber(row.total) : '—'}
                        {isReady && (
                          <span className={`block text-[10px] font-semibold ${row.type === 'cash' ? 'text-[#115332]' : 'text-[#89212C]'}`}>
                            {row.type === 'cash' ? 'نقدي' : 'آجل'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center whitespace-nowrap">
                        {isReady ? (
                          <CheckCircle2 className="w-4 h-4 text-[#16834D] mx-auto" />
                        ) : (
                          <span className="text-[10px] font-bold text-[#89212C]">
                            {row.error || 'يتطلب تفعيل إنشاء العملاء'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => setExcludedIds(prev => [...prev, row.tempId])}
                          aria-label="إزالة الصف"
                          className="w-7 h-7 rounded-lg text-[#6E7E96] hover:bg-[#FCEEEF] hover:text-[#C43D4B] inline-flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
        <span className="text-[11px] text-[#6E7E96] inline-flex items-center gap-1">
          <Layers className="w-3.5 h-3.5" />
          يدعم الأرقام العربية واللاتينية وفواصل Tab / , / ; / |
        </span>
        <div className="flex items-center gap-2 mr-auto">
          <Button variant="secondary" size="md" onClick={onCancel} disabled={isSaving}>
            إلغاء
          </Button>
          <Button
            variant="primary"
            size="md"
            icon={CheckCircle2}
            loading={isSaving}
            disabled={readyRows.length === 0}
            onClick={handleConfirmSave}
          >
            {readyRows.length > 0 ? `حفظ ${readyRows.length} عملية` : 'حفظ العمليات'}
          </Button>
        </div>
      </div>
    </div>
  );
};

interface BulkPasteOperationsModalProps extends BulkPasteOperationsPanelProps {
  onClose: () => void;
}

export const BulkPasteOperationsModal: React.FC<BulkPasteOperationsModalProps> = ({
  onClose,
  ...panelProps
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#162033]/45 backdrop-blur-[3px]"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="surface-modal rounded-3xl max-w-4xl w-full p-5 sm:p-6 text-right max-h-[92vh] overflow-y-auto page-enter"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E7F4FA] text-[#2596C4] flex items-center justify-center shrink-0">
              <ClipboardPaste className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-[#162033]">
                لصق عمليات مبيع بشكل جماعي
              </h3>
              <p className="text-xs text-[#6E7E96]">
                انسخ عدة أسطر من Excel أو Google Sheets والصقها دفعة واحدة مع معاينة قبل الحفظ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#4B5870] flex items-center justify-center cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <BulkPasteOperationsPanel {...panelProps} onCancel={onClose} onSuccessClose={onClose} />
      </div>
    </div>
  );
};
