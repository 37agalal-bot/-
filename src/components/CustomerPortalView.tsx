import React, { useState, useMemo } from 'react';
import {
  FileText,
  Printer,
  Image as ImageIcon,
  Coins,
  ShoppingBag,
  ShieldCheck,
  Download,
} from 'lucide-react';
import { Customer, Operation, Collection, User, AppSettings } from '../types/index.ts';
import {
  formatDateDMY,
  formatCurrency,
  formatNumber,
  buildCustomerStatement,
  toISODateString,
} from '../utils/calculations.ts';
import {
  captureDocumentAsPNG,
  printViaIsolatedIframe,
  triggerFileDownload,
  PrintDocumentData,
} from '../utils/printEngine.ts';
import { exportCustomerStatementExcel } from '../utils/excelExport.ts';
import { Button, SummaryCard, EmptyState } from './ui/DesignSystem.tsx';
import { useToast } from './Toast.tsx';
import { ar } from '../i18n/ar.ts';

interface CustomerPortalViewProps {
  currentUser: User;
  customer: Customer;
  operations: Operation[];
  collections: Collection[];
  settings: AppSettings;
  currency: string;
}

export const CustomerPortalView: React.FC<CustomerPortalViewProps> = ({
  customer,
  operations,
  collections,
  settings,
  currency,
}) => {
  const { showToast } = useToast();
  const [statementFromDate, setStatementFromDate] = useState<string>('');
  const [statementToDate, setStatementToDate] = useState<string>(toISODateString(new Date()));
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [activeTab, setActiveTab] = useState<'statement' | 'operations' | 'collections'>('statement');

  const customerOps = useMemo(
    () => operations.filter(o => o.customerId === customer.id).sort((a, b) => b.date.localeCompare(a.date)),
    [operations, customer.id]
  );

  const customerCollections = useMemo(
    () => collections.filter(c => c.customerId === customer.id).sort((a, b) => b.date.localeCompare(a.date)),
    [collections, customer.id]
  );

  const statement = useMemo(
    () => buildCustomerStatement(customer, operations, collections, statementFromDate || undefined, statementToDate || undefined),
    [customer, operations, collections, statementFromDate, statementToDate]
  );

  const buildStatementDoc = (): PrintDocumentData => ({
    type: 'statement',
    title: 'كشف حساب عميل',
    date: formatDateDMY(new Date()),
    businessName: settings.businessName,
    businessSubtitle: settings.businessSubtitle,
    phone: settings.phone,
    address: settings.address,
    currency,
    customerName: customer.name,
    customerPhone: customer.phone,
    customerAddress: customer.address,
    dateRangeText: `${statementFromDate ? formatDateDMY(statementFromDate) : 'البداية'} حتى ${formatDateDMY(statementToDate)}`,
    openingBalance: statement.openingBalance,
    columns: [
      { header: 'م', key: 'idx', align: 'center', width: '36px' },
      { header: 'التاريخ', key: 'date', align: 'center', width: '80px' },
      { header: 'البيان', key: 'desc', align: 'right' },
      { header: 'مدين', key: 'debit', align: 'center', width: '76px' },
      { header: 'دائن', key: 'credit', align: 'center', width: '76px' },
      { header: 'الرصيد', key: 'balance', align: 'center', width: '82px' },
    ],
    rows: statement.items.map((item, i) => ({
      idx: i + 1,
      date: formatDateDMY(item.date),
      desc: item.description,
      debit: item.debit > 0 ? formatNumber(item.debit) : '-',
      credit: item.credit > 0 ? formatNumber(item.credit) : '-',
      balance: formatNumber(item.balance),
    })),
    summaryBoxes: [
      { label: ar.customers.periodDebits, value: formatCurrency(statement.periodDebits, currency), color: 'red' },
      { label: ar.customers.periodCredits, value: formatCurrency(statement.periodCredits, currency), color: 'green' },
      { label: ar.customers.closingBalance, value: formatCurrency(statement.closingBalance, currency), color: 'blue' },
    ],
    footerNote: settings.a5PrintFooter,
  });

  const handlePrintA5 = async () => {
    try {
      await printViaIsolatedIframe(buildStatementDoc(), 'A5');
    } catch {
      showToast('تعذرت الطباعة.', 'error');
    }
  };

  const handleDownloadPng = async () => {
    setIsExportingImage(true);
    try {
      const fileName = `كشف_حساب_${customer.name.replace(/\s+/g, '_')}_${statementToDate}.png`;
      const { blob } = await captureDocumentAsPNG(buildStatementDoc(), fileName, 'A5');
      triggerFileDownload(blob, fileName);
      showToast('تم حفظ كشف الحساب كصورة PNG عالية الدقة!', 'success');
    } catch (err) {
      console.error('Error generating statement image:', err);
      showToast('حدث خطأ أثناء تصدير صورة كشف الحساب.', 'error');
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportCustomerStatementExcel({
        businessName: settings.businessName,
        customerName: customer.name,
        currency,
        openingBalance: statement.openingBalance,
        closingBalance: statement.closingBalance,
        items: statement.items,
      });
      showToast('تم تصدير كشف الحساب إلى Excel بنجاح.', 'success');
    } catch {
      showToast('تعذر تصدير ملف Excel.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const isDebit = customer.currentBalance > 0;
  const isCredit = customer.currentBalance < 0;

  return (
    <div className="space-y-6 page-enter">
      {/* Welcome Card */}
      <div className="surface-card rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#162033]">
            مرحباً، {customer.name}
          </h1>
          <p className="text-xs sm:text-sm text-[#6E7E96] mt-1 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#16834D]" />
            <span>{ar.portal.readOnlyNotice}</span>
          </p>
        </div>

        <div className={`rounded-2xl px-6 py-4 text-center ${isDebit ? 'bg-[#FCEEEF]' : isCredit ? 'bg-[#E8F6EE]' : 'bg-[#EEF2F8]'}`}>
          <span className="text-xs font-medium text-[#4B5870] block">{ar.portal.balanceNotice}</span>
          <span className={`text-2xl sm:text-3xl font-bold num-tabular mt-1 block ${isDebit ? 'text-[#89212C]' : isCredit ? 'text-[#115332]' : 'text-[#162033]'}`}>
            {formatCurrency(customer.currentBalance, currency)}
          </span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard label="إجمالي المسحوبات الآجلة" value={formatCurrency(statement.periodDebits, currency)} icon={ShoppingBag} tone="purple" />
        <SummaryCard label="إجمالي المدفوعات" value={formatCurrency(statement.periodCredits, currency)} icon={Coins} tone="green" />
        <SummaryCard label="الرصيد الافتتاحي" value={formatCurrency(customer.initialBalance, currency)} icon={FileText} tone="blue" />
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1.5 bg-[#EEF2F8] rounded-2xl overflow-x-auto max-w-full">
        {[
          { id: 'statement', label: 'كشف الحساب A5' },
          { id: 'operations', label: `المشتريات (${customerOps.length})` },
          { id: 'collections', label: `المدفوعات (${customerCollections.length})` },
        ].map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as 'statement' | 'operations' | 'collections')}
            className={`px-4 h-9 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-all ${
              activeTab === tab.id ? 'bg-white text-[#0D5473] shadow-[0_2px_6px_rgba(22,32,51,0.06)]' : 'text-[#4B5870]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Statement */}
      {activeTab === 'statement' && (
        <div className="space-y-4">
          <div className="no-print surface-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-[#6E7E96] font-semibold">من:</label>
              <input type="date" value={statementFromDate} onChange={e => setStatementFromDate(e.target.value)} className="surface-input h-9 px-3 rounded-xl num-tabular" />
              <label className="text-[#6E7E96] font-semibold">إلى:</label>
              <input type="date" value={statementToDate} onChange={e => setStatementToDate(e.target.value)} className="surface-input h-9 px-3 rounded-xl num-tabular" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" icon={Printer} onClick={handlePrintA5}>طباعة A5</Button>
              <Button variant="purple" size="sm" icon={ImageIcon} loading={isExportingImage} onClick={handleDownloadPng}>
                حفظ كصورة PNG
              </Button>
              <Button variant="success" size="sm" icon={Download} loading={isExportingExcel} onClick={handleExportExcel}>
                Excel
              </Button>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5 sm:p-7 max-w-[148mm] mx-auto">
            <div className="bg-[#E7F4FA] rounded-2xl p-4 mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0D5473]">{settings.businessName}</h2>
                <p className="text-xs text-[#4B5870]">{settings.businessSubtitle}</p>
              </div>
              <div className="text-left shrink-0">
                <span className="inline-block px-3 py-1 bg-[#2596C4] text-white rounded-xl text-xs font-bold">كشف حساب A5</span>
                <p className="text-[11px] text-[#4B5870] mt-1 num-tabular">{formatDateDMY(new Date())}</p>
              </div>
            </div>

            <div className="bg-[#F2EBF7] rounded-xl px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-[#4A2766] mb-3">
              <span>{ar.customers.openingBalance}</span>
              <span className="num-tabular font-bold">{formatCurrency(statement.openingBalance, currency)}</span>
            </div>

            <div className="overflow-x-auto rounded-xl">
              <table className="w-full text-right text-xs border-collapse">
                <thead className="bg-[#7C4BA0] text-white">
                  <tr>
                    <th className="py-2.5 px-2 text-center w-8">م</th>
                    <th className="py-2.5 px-2">التاريخ</th>
                    <th className="py-2.5 px-2">البيان</th>
                    <th className="py-2.5 px-2 text-center">مدين</th>
                    <th className="py-2.5 px-2 text-center">دائن</th>
                    <th className="py-2.5 px-2 text-center">الرصيد</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#6E7E96] bg-[#F8FAFD]">لا توجد حركات خلال هذه الفترة.</td>
                    </tr>
                  ) : (
                    statement.items.map((item, idx) => (
                      <tr key={item.id} className={idx % 2 === 1 ? 'bg-[#F4F7FC]' : 'bg-white'}>
                        <td className="py-2 px-2 text-center num-tabular text-[#6E7E96] font-semibold">{idx + 1}</td>
                        <td className="py-2 px-2 num-tabular whitespace-nowrap">{formatDateDMY(item.date)}</td>
                        <td className="py-2 px-2 break-words">{item.description}</td>
                        <td className="py-2 px-2 text-center num-tabular text-[#89212C] font-semibold">{item.debit > 0 ? formatNumber(item.debit) : '-'}</td>
                        <td className="py-2 px-2 text-center num-tabular text-[#115332] font-semibold">{item.credit > 0 ? formatNumber(item.credit) : '-'}</td>
                        <td className="py-2 px-2 text-center num-tabular font-bold text-[#0D5473]">{formatNumber(item.balance)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="bg-[#FCEEEF] p-2.5 rounded-xl">
                <span className="text-[10px] text-[#4B5870] block">المسحوبات</span>
                <span className="font-bold text-[#89212C] num-tabular mt-0.5 block">{formatCurrency(statement.periodDebits, currency)}</span>
              </div>
              <div className="bg-[#E8F6EE] p-2.5 rounded-xl">
                <span className="text-[10px] text-[#4B5870] block">المسدد</span>
                <span className="font-bold text-[#115332] num-tabular mt-0.5 block">{formatCurrency(statement.periodCredits, currency)}</span>
              </div>
              <div className="bg-[#E7F4FA] p-2.5 rounded-xl">
                <span className="text-[10px] text-[#4B5870] block">الرصيد النهائي</span>
                <span className="font-bold text-[#0D5473] num-tabular mt-0.5 block">{formatCurrency(statement.closingBalance, currency)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Operations */}
      {activeTab === 'operations' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          {customerOps.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="لا توجد مشتريات مسجلة" tone="purple" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm border-collapse">
                <thead className="sticky top-0 bg-[#F2EBF7] text-[#4A2766]">
                  <tr>
                    <th className="py-3 px-4 font-bold">التاريخ</th>
                    <th className="py-3 px-4 font-bold">عربية</th>
                    <th className="py-3 px-4 font-bold">البيان</th>
                    <th className="py-3 px-3 font-bold text-center">العدد</th>
                    <th className="py-3 px-3 font-bold text-center">السعر</th>
                    <th className="py-3 px-4 font-bold text-center">الناتج</th>
                  </tr>
                </thead>
                <tbody>
                  {customerOps.map((op, idx) => (
                    <tr key={op.id} className={idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'}>
                      <td className="py-3 px-4 num-tabular whitespace-nowrap">{formatDateDMY(op.date)}</td>
                      <td className="py-3 px-4 text-[#4B5870]">{op.cartVehicle}</td>
                      <td className="py-3 px-4 font-medium">{op.description}</td>
                      <td className="py-3 px-3 text-center num-tabular">{formatNumber(op.quantity)}</td>
                      <td className="py-3 px-3 text-center num-tabular">{formatNumber(op.price)}</td>
                      <td className="py-3 px-4 text-center num-tabular font-bold text-[#0D5473]">{formatCurrency(op.total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Collections */}
      {activeTab === 'collections' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          {customerCollections.length === 0 ? (
            <EmptyState icon={Coins} title="لا توجد مدفوعات مسجلة" tone="green" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm border-collapse">
                <thead className="sticky top-0 bg-[#E8F6EE] text-[#115332]">
                  <tr>
                    <th className="py-3 px-4 font-bold">رقم السند</th>
                    <th className="py-3 px-4 font-bold">التاريخ</th>
                    <th className="py-3 px-4 font-bold text-center">المبلغ المسدد</th>
                    <th className="py-3 px-4 font-bold">ملاحظات</th>
                  </tr>
                </thead>
                <tbody>
                  {customerCollections.map((c, idx) => (
                    <tr key={c.id} className={idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'}>
                      <td className="py-3 px-4 num-tabular font-semibold text-[#115332]">{c.receiptNumber || '—'}</td>
                      <td className="py-3 px-4 num-tabular">{formatDateDMY(c.date)}</td>
                      <td className="py-3 px-4 text-center num-tabular font-bold text-[#115332]">{formatCurrency(c.amount, currency)}</td>
                      <td className="py-3 px-4 text-[#6E7E96] text-xs">{c.notes || 'سداد دفعة نقدية'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
