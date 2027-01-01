import React, { useState, useMemo, useEffect } from 'react';
import {
  Lock,
  Unlock,
  Wallet,
  TrendingUp,
  Receipt,
  Coins,
  Calendar,
  CheckCircle2,
  BarChart3,
  Minus,
  Equal,
  Printer,
  FileText,
} from 'lucide-react';
import { Operation, Collection, Expense, SupplierInvoice, DailyClosing, User } from '../types/index.ts';
import { formatDateDMY, formatCurrency, formatNumber, calculateDailyClosing, toISODateString } from '../utils/calculations.ts';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { PrintDocumentData } from '../utils/printEngine.ts';
import { Button, SummaryCard, PageHeader } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

interface DailyClosingViewProps {
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  operations: Operation[];
  collections: Collection[];
  expenses: Expense[];
  invoices: SupplierInvoice[];
  closing: DailyClosing;
  currentUser: User | null;
  currency: string;
  businessName?: string;
  onToggleDayClosing: (date: string, lock: boolean, notes?: string) => Promise<void>;
}

export const DailyClosingView: React.FC<DailyClosingViewProps> = ({
  selectedDate,
  setSelectedDate,
  operations,
  collections,
  expenses,
  invoices,
  closing,
  currentUser,
  currency,
  businessName = 'المنظومة المحاسبية',
  onToggleDayClosing,
}) => {
  const [closingNotes, setClosingNotes] = useState(closing.notes || '');
  const [periodRange, setPeriodRange] = useState<'day' | 'week' | 'month'>('day');
  const [activePrintDocument, setActivePrintDocument] = useState<PrintDocumentData | null>(null);
  const [isToggling, setIsToggling] = useState(false);

  useEffect(() => {
    setClosingNotes(closing.notes || '');
  }, [selectedDate, closing.notes]);

  const liveMetrics = useMemo(
    () => calculateDailyClosing(selectedDate, operations, collections, expenses, invoices, closing),
    [selectedDate, operations, collections, expenses, invoices, closing]
  );

  const past7DaysData = useMemo(() => {
    const list = [];
    const [y, m, dayNum] = selectedDate.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, dayNum || 1);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const iso = toISODateString(d);
      const metrics = calculateDailyClosing(iso, operations, collections, expenses, invoices);
      list.push({
        date: iso,
        label: formatDateDMY(iso),
        sales: metrics.totalSales,
        expenses: metrics.totalExpenses + metrics.totalInvoices,
        collections: metrics.totalCollections,
      });
    }
    return list;
  }, [selectedDate, operations, collections, expenses, invoices]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    let filteredOps = operations;
    if (periodRange === 'day') {
      filteredOps = operations.filter(o => o.date === selectedDate);
    } else if (periodRange === 'week') {
      const weekDates = new Set(past7DaysData.map(d => d.date));
      filteredOps = operations.filter(o => weekDates.has(o.date));
    }
    for (const op of filteredOps) {
      const existing = map.get(op.customerId) || { name: op.customerName, total: 0, count: 0 };
      existing.total += op.total;
      existing.count += 1;
      map.set(op.customerId, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total).slice(0, 5);
  }, [operations, selectedDate, periodRange, past7DaysData]);

  const maxCustomerSales = topCustomers[0]?.total || 1;
  const maxChartBar = Math.max(...past7DaysData.map(d => Math.max(d.sales, d.expenses)), 1);
  const hasAnyChartData = past7DaysData.some(d => d.sales > 0 || d.expenses > 0);

  const handleToggleClose = async () => {
    setIsToggling(true);
    try {
      await onToggleDayClosing(selectedDate, !liveMetrics.isClosed, closingNotes);
    } finally {
      setIsToggling(false);
    }
  };

  const handleOpenPrintPreview = () => {
    const dateFormatted = formatDateDMY(selectedDate);
    const dayOps = operations.filter(o => o.date === selectedDate);
    const dayCols = collections.filter(c => c.date === selectedDate);
    const dayExp = expenses.filter(e => e.date === selectedDate);
    const dayInv = invoices.filter(i => i.date === selectedDate);

    setActivePrintDocument({
      type: 'closing',
      title: 'تقرير الإقفال واليومية',
      subtitle: liveMetrics.isClosed ? 'يومية مقفلة ومعتمدة' : 'يومية مفتوحة للتعديل',
      date: dateFormatted,
      businessName,
      currency,
      columns: [
        { header: 'م', key: 'idx', align: 'center', width: '40px' },
        { header: 'البند / الحساب', key: 'item', align: 'right', width: '32%' },
        { header: 'البيان والتفاصيل', key: 'desc', align: 'right' },
        { header: 'القيمة', key: 'val', align: 'center', width: '110px' },
      ],
      rows: [
        {
          idx: 1,
          item: 'إجمالي المبيعات',
          desc: `نقدي: ${formatCurrency(liveMetrics.cashSales, currency)} · آجل: ${formatCurrency(liveMetrics.creditSales, currency)} (${dayOps.length} عملية)`,
          val: formatCurrency(liveMetrics.totalSales, currency),
        },
        {
          idx: 2,
          item: 'إجمالي التحصيلات',
          desc: `سندات قبض مستلمة من العملاء (${dayCols.length} سند)`,
          val: formatCurrency(liveMetrics.totalCollections, currency),
        },
        {
          idx: 3,
          item: 'إجمالي المصروفات',
          desc: `مصروفات تشغيلية يومية (${dayExp.length} بند)`,
          val: `-${formatCurrency(liveMetrics.totalExpenses, currency)}`,
        },
        {
          idx: 4,
          item: 'فواتير الموردين',
          desc: `مدفوعات مسددة للموردين (${dayInv.length} فاتورة)`,
          val: `-${formatCurrency(liveMetrics.totalInvoices, currency)}`,
        },
      ],
      summaryBoxes: [
        { label: 'صافي نتيجة اليوم', value: formatCurrency(liveMetrics.dailyNetResult, currency), color: liveMetrics.dailyNetResult >= 0 ? 'purple' : 'red' },
        { label: 'النقدية بالدرج', value: formatCurrency(liveMetrics.cashInDrawer, currency), color: 'green' },
        { label: 'الآجل المتولد', value: formatCurrency(liveMetrics.creditSales, currency), color: 'red' },
      ],
      footerNote: `تم إقفال ومراجعة اليومية بواسطة ${liveMetrics.closedByUserName || currentUser?.name || 'إدارة المنشأة'}.`,
      signatures: ['أمين الصندوق', 'إدارة الحسابات'],
    });
  };

  return (
    <div className="space-y-6 page-enter">
      <PageHeader
        title="التقارير واليومية"
        subtitle={`${liveMetrics.isClosed ? 'الحالة: يومية مقفلة ومعتمدة' : 'الحالة: يومية مفتوحة للتسجيل'} · ${formatDateDMY(selectedDate)}`}
        icon={BarChart3}
        tone="purple"
        actions={
          <>
            <div className="flex items-center gap-2 surface-input rounded-xl px-3 h-10">
              <Calendar className="w-4 h-4 text-[#7C4BA0] shrink-0" />
              <input
                type="date"
                aria-label={ar.closing.date}
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-[#162033] num-tabular cursor-pointer"
              />
            </div>

            <Button variant="secondary" size="md" icon={Printer} onClick={handleOpenPrintPreview}>
              طباعة A5
            </Button>

            {currentUser?.role === 'admin' && (
              <Button
                variant={liveMetrics.isClosed ? 'secondary' : 'purple'}
                size="md"
                icon={liveMetrics.isClosed ? Unlock : Lock}
                loading={isToggling}
                onClick={handleToggleClose}
              >
                {liveMetrics.isClosed ? 'إلغاء الإقفال' : 'إقفال اليومية'}
              </Button>
            )}
          </>
        }
      />

      {liveMetrics.isClosed && (
        <div className="bg-[#FDF5E6] text-[#784D0C] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>تم الإقفال بواسطة: {liveMetrics.closedByUserName || 'المشرف'}</span>
          </div>
          {liveMetrics.notes && <span className="opacity-85">ملاحظة: {liveMetrics.notes}</span>}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          label="إجمالي المبيعات"
          value={formatCurrency(liveMetrics.totalSales, currency)}
          sublabel={`نقدي: ${formatCurrency(liveMetrics.cashSales, currency)} · آجل: ${formatCurrency(liveMetrics.creditSales, currency)}`}
          icon={TrendingUp}
          tone="blue"
        />
        <SummaryCard
          label="المصاريف والفواتير"
          value={formatCurrency(liveMetrics.totalExpenses + liveMetrics.totalInvoices, currency)}
          sublabel={`مصاريف: ${formatCurrency(liveMetrics.totalExpenses, currency)} · موردين: ${formatCurrency(liveMetrics.totalInvoices, currency)}`}
          icon={Receipt}
          tone="red"
        />
        <SummaryCard
          label="النقدية بالدرج"
          value={formatCurrency(liveMetrics.cashInDrawer, currency)}
          sublabel={`التحصيلات: ${formatCurrency(liveMetrics.totalCollections, currency)}`}
          icon={Wallet}
          tone={liveMetrics.cashInDrawer >= 0 ? 'green' : 'red'}
        />
        <SummaryCard
          label="صافي نتيجة اليوم"
          value={formatCurrency(liveMetrics.dailyNetResult, currency)}
          sublabel="المبيعات − المصاريف − الفواتير"
          icon={Coins}
          tone={liveMetrics.dailyNetResult >= 0 ? 'purple' : 'red'}
        />
      </div>

      {/* Daily Formula Card */}
      <div className="surface-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-[#162033]">معادلة احتساب نتيجة اليومية</h2>

        <div className="flex flex-wrap items-center justify-between gap-4 p-5 bg-[#F4F6FB] rounded-2xl">
          <div className="text-center flex-1 min-w-[100px]">
            <span className="text-xs text-[#6E7E96] block">إجمالي المبيعات</span>
            <span className="text-lg font-bold text-[#0D5473] num-tabular mt-1 block">{formatNumber(liveMetrics.totalSales)}</span>
          </div>
          <Minus className="w-5 h-5 text-[#9AA8BC] shrink-0" />
          <div className="text-center flex-1 min-w-[100px]">
            <span className="text-xs text-[#6E7E96] block">المصروفات</span>
            <span className="text-lg font-bold text-[#89212C] num-tabular mt-1 block">{formatNumber(liveMetrics.totalExpenses)}</span>
          </div>
          <Minus className="w-5 h-5 text-[#9AA8BC] shrink-0" />
          <div className="text-center flex-1 min-w-[100px]">
            <span className="text-xs text-[#6E7E96] block">فواتير الموردين</span>
            <span className="text-lg font-bold text-[#4A2766] num-tabular mt-1 block">{formatNumber(liveMetrics.totalInvoices)}</span>
          </div>
          <Equal className="w-5 h-5 text-[#9AA8BC] shrink-0" />
          <div className="text-center bg-[#F2EBF7] px-5 py-3 rounded-2xl flex-1 min-w-[130px]">
            <span className="text-xs font-semibold text-[#4A2766] block">نتيجة اليوم</span>
            <span className="text-xl font-bold text-[#4A2766] num-tabular mt-0.5 block">
              {formatCurrency(liveMetrics.dailyNetResult, currency)}
            </span>
          </div>
        </div>

        {!liveMetrics.isClosed && currentUser?.role === 'admin' && (
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <label className="text-xs font-semibold text-[#4B5870]">ملاحظات إقفال اليومية (اختياري):</label>
            <input
              type="text"
              placeholder="مثال: تم الجرد ومطابقة النقدية..."
              value={closingNotes}
              onChange={e => setClosingNotes(e.target.value)}
              className="surface-input flex-1 min-w-[200px] h-10 px-3 rounded-xl text-xs sm:text-sm"
            />
          </div>
        )}
      </div>

      {/* Analytics Section */}
      <div className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#162033]">مؤشرات الأداء والتحليل</h2>
          <div className="inline-flex items-center gap-1 bg-[#EEF2F8] p-1 rounded-xl text-xs font-semibold">
            {[
              { id: 'day', label: 'اليوم' },
              { id: 'week', label: 'الأسبوع' },
              { id: 'month', label: 'الكل' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodRange(tab.id as 'day' | 'week' | 'month')}
                className={`px-3.5 h-8 rounded-lg cursor-pointer transition-all ${
                  periodRange === tab.id ? 'bg-white text-[#162033] shadow-[0_1px_4px_rgba(22,32,51,0.08)]' : 'text-[#6E7E96]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Bar Chart */}
          <div className="bg-[#F8FAFD] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-[#162033]">المبيعات مقابل النفقات (آخر 7 أيام)</span>
              <div className="flex items-center gap-3 text-[11px] font-medium text-[#6E7E96]">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#2596C4]"></span> مبيعات
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E07A85]"></span> نفقات
                </span>
              </div>
            </div>

            {!hasAnyChartData ? (
              <div className="h-44 flex items-center justify-center text-xs text-[#6E7E96]">
                لا توجد بيانات لعرض الرسم البياني حالياً.
              </div>
            ) : (
              <div className="h-44 flex items-end justify-between gap-2 pt-4">
                {past7DaysData.map(d => {
                  const salesH = d.sales > 0 ? Math.max(Math.round((d.sales / maxChartBar) * 124), 6) : 3;
                  const expH = d.expenses > 0 ? Math.max(Math.round((d.expenses / maxChartBar) * 124), 6) : 3;
                  const isSelected = d.date === selectedDate;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setSelectedDate(d.date)}
                      className={`flex-1 flex flex-col items-center gap-1.5 p-1.5 rounded-xl cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#E7F4FA]' : 'hover:bg-[#EEF2F8]'
                      }`}
                    >
                      <div className="flex items-end justify-center gap-1 w-full h-32">
                        <div style={{ height: `${salesH}px` }} className="w-2.5 bg-[#2596C4] rounded-t-md" title={`مبيعات: ${d.sales}`} />
                        <div style={{ height: `${expH}px` }} className="w-2.5 bg-[#E07A85] rounded-t-md" title={`نفقات: ${d.expenses}`} />
                      </div>
                      <span className="text-[10px] text-[#6E7E96] num-tabular whitespace-nowrap">
                        {d.label.split('.')[0]}/{d.label.split('.')[1]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top Customers */}
          <div className="bg-[#F8FAFD] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-[#162033]">أكثر العملاء نشاطاً</span>
              <FileText className="w-4 h-4 text-[#7C4BA0]" />
            </div>
            {topCustomers.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-[#6E7E96]">
                لا توجد مبيعات مسجلة في هذا النطاق.
              </div>
            ) : (
              <div className="space-y-3.5">
                {topCustomers.map((cust, i) => {
                  const pct = Math.max(Math.round((cust.total / maxCustomerSales) * 100), 4);
                  return (
                    <div key={cust.name} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#162033] truncate max-w-[200px]">
                          {i + 1}. {cust.name}
                        </span>
                        <span className="font-bold text-[#4A2766] num-tabular">
                          {formatCurrency(cust.total, currency)}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#E6ECF5] rounded-full overflow-hidden">
                        <div style={{ width: `${pct}%` }} className="h-full bg-[#7C4BA0] rounded-full transition-all" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {activePrintDocument && (
        <PrintPreviewModal documentData={activePrintDocument} onClose={() => setActivePrintDocument(null)} />
      )}
    </div>
  );
};
