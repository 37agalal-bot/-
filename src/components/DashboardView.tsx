import React, { useMemo } from 'react';
import {
  TrendingUp,
  Coins,
  Receipt,
  FileText,
  Wallet,
  Calculator,
  Plus,
  Users,
  ArrowLeft,
  Calendar,
  ShoppingBag,
  BarChart3,
} from 'lucide-react';
import {
  Operation,
  Collection,
  Expense,
  SupplierInvoice,
  Customer,
  DailyClosing,
} from '../types/index.ts';
import { formatCurrency, formatDateDMY, formatNumber, calculateDailyClosing, toISODateString } from '../utils/calculations.ts';
import { Button, SummaryCard, EmptyState, PageHeader } from './ui/DesignSystem.tsx';

interface DashboardViewProps {
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  operations: Operation[];
  collections: Collection[];
  expenses: Expense[];
  invoices: SupplierInvoice[];
  customers: Customer[];
  closing: DailyClosing;
  currency: string;
  businessName: string;
  onNavigate: (tab: string) => void;
  onQuickAddOperation: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  selectedDate,
  setSelectedDate,
  operations,
  collections,
  expenses,
  invoices,
  customers,
  closing,
  currency,
  businessName,
  onNavigate,
  onQuickAddOperation,
}) => {
  const dayOperations = useMemo(
    () => operations.filter(o => o.date === selectedDate).sort((a, b) => b.rowNumber - a.rowNumber),
    [operations, selectedDate]
  );

  const dayCollections = useMemo(
    () => collections.filter(c => c.date === selectedDate),
    [collections, selectedDate]
  );

  const past7Days = useMemo(() => {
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
        shortLabel: formatDateDMY(iso).split('.').slice(0, 2).join('/'),
        sales: metrics.totalSales,
        collections: metrics.totalCollections,
        outflow: metrics.totalExpenses + metrics.totalInvoices,
      });
    }
    return list;
  }, [selectedDate, operations, collections, expenses, invoices]);

  const maxBar = useMemo(
    () => Math.max(...past7Days.map(d => Math.max(d.sales, d.outflow, d.collections)), 1),
    [past7Days]
  );

  const hasAnyWeeklyActivity = past7Days.some(d => d.sales > 0 || d.outflow > 0 || d.collections > 0);
  const totalDebtorsBalance = useMemo(
    () => customers.reduce((sum, c) => sum + (c.currentBalance > 0 ? c.currentBalance : 0), 0),
    [customers]
  );

  return (
    <div className="space-y-6 page-enter">
      {/* Header */}
      <PageHeader
        title={`مرحباً، ${businessName}`}
        subtitle={`ملخص الأداء المالي ليوم ${formatDateDMY(selectedDate)}`}
        icon={BarChart3}
        tone="blue"
        actions={
          <>
            <div className="flex items-center gap-2 surface-input rounded-xl px-3 h-10">
              <Calendar className="w-4 h-4 text-[#2596C4] shrink-0" />
              <input
                type="date"
                aria-label="تاريخ العرض"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-[#162033] num-tabular cursor-pointer"
              />
            </div>
            <Button variant="primary" size="md" icon={Plus} onClick={onQuickAddOperation}>
              إضافة عملية
            </Button>
          </>
        }
      />

      {/* 6 Required Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <SummaryCard
          label="إجمالي المبيعات"
          value={formatCurrency(closing.totalSales, currency)}
          sublabel={`نقدي: ${formatCurrency(closing.cashSales, currency)} · آجل: ${formatCurrency(closing.creditSales, currency)}`}
          icon={TrendingUp}
          tone="blue"
          onClick={() => onNavigate('operations')}
        />
        <SummaryCard
          label="التحصيلات"
          value={formatCurrency(closing.totalCollections, currency)}
          sublabel={`${dayCollections.length} سند قبض مسجل اليوم`}
          icon={Coins}
          tone="green"
          onClick={() => onNavigate('collections')}
        />
        <SummaryCard
          label="المصاريف"
          value={formatCurrency(closing.totalExpenses, currency)}
          sublabel="نفقات تشغيلية مخصومة من اليومية"
          icon={Receipt}
          tone="red"
          onClick={() => onNavigate('expenses')}
        />
        <SummaryCard
          label="الفواتير المدفوعة"
          value={formatCurrency(closing.totalInvoices, currency)}
          sublabel="مدفوعات الموردين المسددة من الدرج"
          icon={FileText}
          tone="purple"
          onClick={() => onNavigate('invoices')}
        />
        <SummaryCard
          label="النقدية بالدرج"
          value={formatCurrency(closing.cashInDrawer, currency)}
          sublabel="النقدي + التحصيلات − المصاريف − الفواتير"
          icon={Wallet}
          tone={closing.cashInDrawer >= 0 ? 'green' : 'red'}
          onClick={() => onNavigate('reports')}
        />
        <SummaryCard
          label="إجمالي اليومية"
          value={formatCurrency(closing.dailyNetResult, currency)}
          sublabel={closing.isClosed ? 'اليومية مقفلة ومعتمدة' : 'المبيعات − المصاريف − الفواتير'}
          icon={Calculator}
          tone={closing.dailyNetResult >= 0 ? 'purple' : 'red'}
          onClick={() => onNavigate('reports')}
        />
      </div>

      {/* Main Two-Column Insights Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Daily Sales */}
        <div className="lg:col-span-2 surface-card rounded-2xl overflow-hidden flex flex-col">
          <div className="p-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#162033]">أحدث عمليات اليوم</h2>
              <p className="text-xs text-[#6E7E96] mt-0.5">{dayOperations.length} عملية مسجلة بتاريخ {formatDateDMY(selectedDate)}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              icon={ArrowLeft}
              onClick={() => onNavigate('operations')}
            >
              عرض الكل
            </Button>
          </div>

          {dayOperations.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="لا توجد عمليات مبيع لهذا اليوم"
              description="ابدأ بتسجيل أول عملية بيع نقدية أو آجلة لتحديث الأرصدة واليومية تلقائياً."
              actionLabel="تسجيل أول عملية"
              actionIcon={Plus}
              onAction={onQuickAddOperation}
              tone="blue"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm border-collapse">
                <thead className="sticky top-0 bg-[#F2EBF7] text-[#4A2766]">
                  <tr>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">العميل</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">البيان</th>
                    <th className="py-3 px-3 font-semibold text-center whitespace-nowrap">النوع</th>
                    <th className="py-3 px-4 font-semibold text-left whitespace-nowrap">الناتج</th>
                  </tr>
                </thead>
                <tbody>
                  {dayOperations.slice(0, 6).map((op, idx) => (
                    <tr
                      key={op.id}
                      className={`transition-colors hover:bg-[#E7F4FA]/50 ${
                        idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'
                      }`}
                    >
                      <td className="py-3 px-4 font-semibold text-[#162033] whitespace-nowrap">
                        {op.customerName}
                      </td>
                      <td className="py-3 px-4 text-[#4B5870] max-w-[220px] truncate">
                        {op.description}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            op.type === 'cash' ? 'text-[#115332]' : 'text-[#89212C]'
                          }`}
                        >
                          {op.type === 'cash' ? 'نقدي' : 'آجل'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-left font-bold text-[#0D5473] num-tabular whitespace-nowrap">
                        {formatCurrency(op.total, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Side: Weekly Pulse & Customers Summary */}
        <div className="space-y-6">
          {/* 7-day activity bars */}
          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#162033]">حركة آخر 7 أيام</h2>
              <div className="flex items-center gap-3 text-[11px] font-medium text-[#6E7E96]">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#2596C4]"></span>
                  مبيعات
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#C43D4B]"></span>
                  نفقات
                </span>
              </div>
            </div>

            {!hasAnyWeeklyActivity ? (
              <div className="py-10 text-center">
                <p className="text-xs text-[#6E7E96]">ستظهر حركة المبيعات والمصاريف هنا بمجرد تسجيل البيانات.</p>
              </div>
            ) : (
              <div className="h-44 flex items-end justify-between gap-2 pt-4">
                {past7Days.map(day => {
                  const salesH = day.sales > 0 ? Math.max(Math.round((day.sales / maxBar) * 124), 6) : 3;
                  const outH = day.outflow > 0 ? Math.max(Math.round((day.outflow / maxBar) * 124), 6) : 3;
                  const isToday = day.date === selectedDate;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      title={`${day.shortLabel} — مبيعات: ${formatNumber(day.sales)}`}
                      className={`flex-1 flex flex-col items-center gap-1.5 p-1.5 rounded-xl cursor-pointer transition-colors ${
                        isToday ? 'bg-[#E7F4FA]' : 'hover:bg-[#EEF2F8]'
                      }`}
                    >
                      <div className="h-32 flex items-end justify-center gap-1 w-full">
                        <div
                          style={{ height: `${salesH}px` }}
                          className="w-2.5 rounded-t-md bg-[#2596C4] transition-all"
                        />
                        <div
                          style={{ height: `${outH}px` }}
                          className="w-2.5 rounded-t-md bg-[#E07A85] transition-all"
                        />
                      </div>
                      <span className={`text-[10px] num-tabular whitespace-nowrap ${isToday ? 'font-bold text-[#0D5473]' : 'text-[#6E7E96]'}`}>
                        {day.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Customers Balance Summary */}
          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F2EBF7] text-[#7C4BA0] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#162033]">أرصدة العملاء</h3>
                  <p className="text-xs text-[#6E7E96] num-tabular">{customers.length} عميل مسجل</p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => onNavigate('customers')}>
                إدارة
              </Button>
            </div>
            <div className="bg-[#FCEEEF] rounded-xl p-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#89212C]">إجمالي المديونيات المستحقة</span>
              <span className="text-base font-bold text-[#89212C] num-tabular">
                {formatCurrency(totalDebtorsBalance, currency)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
