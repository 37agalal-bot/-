import React, { useState, useMemo, useEffect } from 'react';
import {
  FileText,
  Printer,
  Image as ImageIcon,
  Coins,
  ShoppingBag,
  ShieldCheck,
  Download,
  Bell,
  BellRing,
  CheckCheck,
  ArrowLeft,
} from 'lucide-react';
import {
  Customer,
  Operation,
  Collection,
  User,
  AppSettings,
  AppNotification,
} from '../types/index.ts';
import {
  formatDateDMY,
  formatCurrency,
  formatNumber,
  buildCustomerStatement,
  toISODateString,
} from '../utils/calculations.ts';
import {
  BrowserNotifPermission,
  formatNotificationTime,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '../utils/notifications.ts';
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
  notifications: AppNotification[];
  openNotificationsSignal?: number;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  settings: AppSettings;
  currency: string;
}

export const CustomerPortalView: React.FC<CustomerPortalViewProps> = ({
  customer,
  operations,
  collections,
  notifications,
  openNotificationsSignal = 0,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  settings,
  currency,
}) => {
  const { showToast } = useToast();
  const [statementFromDate, setStatementFromDate] = useState<string>('');
  const [statementToDate, setStatementToDate] = useState<string>(toISODateString(new Date()));
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [activeTab, setActiveTab] = useState<'statement' | 'operations' | 'collections' | 'notifications'>('statement');
  const [notifPermission, setNotifPermission] = useState<BrowserNotifPermission>(() =>
    getBrowserNotificationPermission()
  );

  useEffect(() => {
    if (openNotificationsSignal > 0) {
      setActiveTab('notifications');
    }
  }, [openNotificationsSignal]);

  const unreadNotifications = useMemo(
    () => notifications.filter(n => !n.read),
    [notifications]
  );

  const handleEnableBrowserNotifications = async () => {
    const result = await requestBrowserNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      showToast('تم تفعيل إشعارات الجهاز بنجاح! ستصلك تنبيهات عند أي إضافة جديدة.', 'success');
    } else if (result === 'denied') {
      showToast('تم حظر الإشعارات من المتصفح. يمكنك تفعيلها من إعدادات الموقع في المتصفح.', 'info');
    } else if (result === 'unsupported') {
      showToast('متصفحك الحالي لا يدعم إشعارات الجهاز، وستصلك الإشعارات داخل الحساب مباشرة.', 'info');
    }
  };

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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={handleEnableBrowserNotifications}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#E7F4FA] hover:bg-[#D5ECF7] text-[#0D5473] text-xs font-semibold cursor-pointer transition-colors"
              >
                <BellRing className="w-3.5 h-3.5 text-[#2596C4]" />
                <span>تفعيل إشعارات الجهاز</span>
              </button>
            )}
            {notifPermission === 'granted' && (
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#E8F6EE] text-[#115332] text-xs font-semibold">
                <BellRing className="w-3.5 h-3.5" />
                <span>إشعارات الجهاز مفعّلة</span>
              </span>
            )}
          </div>
        </div>

        <div className={`rounded-2xl px-6 py-4 text-center ${isDebit ? 'bg-[#FCEEEF]' : isCredit ? 'bg-[#E8F6EE]' : 'bg-[#EEF2F8]'}`}>
          <span className="text-xs font-medium text-[#4B5870] block">{ar.portal.balanceNotice}</span>
          <span className={`text-2xl sm:text-3xl font-bold num-tabular mt-1 block ${isDebit ? 'text-[#89212C]' : isCredit ? 'text-[#115332]' : 'text-[#162033]'}`}>
            {formatCurrency(customer.currentBalance, currency)}
          </span>
        </div>
      </div>

      {/* Unread Account Updates Banner */}
      {unreadNotifications.length > 0 && activeTab !== 'notifications' && (
        <div className="bg-[#E7F4FA] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 page-enter">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2596C4] text-white flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0D5473]">
                {unreadNotifications.length === 1
                  ? 'لديك إشعار جديد في حسابك'
                  : `لديك ${unreadNotifications.length} إشعارات جديدة في حسابك`}
              </p>
              <p className="text-xs text-[#31556A] mt-0.5 truncate">
                {unreadNotifications[0].title}
                {unreadNotifications[0].message ? ` — ${unreadNotifications[0].message}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setActiveTab('notifications')}
            >
              عرض الإشعارات
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={onMarkAllNotificationsRead}
            >
              تحديد كمقروء
            </Button>
          </div>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard label="إجمالي المسحوبات الآجلة" value={formatCurrency(statement.periodDebits, currency)} icon={ShoppingBag} tone="purple" />
        <SummaryCard label="إجمالي المدفوعات" value={formatCurrency(statement.periodCredits, currency)} icon={Coins} tone="green" />
        <SummaryCard label="الرصيد الافتتاحي" value={formatCurrency(customer.initialBalance, currency)} icon={FileText} tone="blue" />
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1.5 bg-[#EEF2F8] rounded-2xl overflow-x-auto max-w-full">
        {[
          { id: 'statement', label: 'كشف الحساب A5', badge: 0 },
          { id: 'operations', label: `المشتريات (${customerOps.length})`, badge: 0 },
          { id: 'collections', label: `المدفوعات (${customerCollections.length})`, badge: 0 },
          { id: 'notifications', label: 'الإشعارات', badge: unreadNotifications.length },
        ].map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as 'statement' | 'operations' | 'collections' | 'notifications')}
            className={`px-4 h-9 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-all inline-flex items-center gap-1.5 ${
              activeTab === tab.id ? 'bg-white text-[#0D5473] shadow-[0_2px_6px_rgba(22,32,51,0.06)]' : 'text-[#4B5870]'
            }`}
          >
            <span>{tab.label}</span>
            {tab.badge > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C43D4B] text-white text-[10px] font-bold inline-flex items-center justify-center num-tabular">
                {tab.badge > 99 ? '99+' : tab.badge}
              </span>
            )}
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

      {/* Tab 4: Customer Notifications */}
      {activeTab === 'notifications' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#E7F4FA] text-[#2596C4] flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#162033]">سجل إشعارات حسابك</h2>
                <p className="text-xs text-[#6E7E96] mt-0.5">
                  {notifPermission === 'granted'
                    ? 'إشعارات الجهاز مفعّلة وتصلك فور إضافة أي عملية أو دفعة جديدة.'
                    : notifPermission === 'denied'
                    ? 'إشعارات المتصفح محظورة حالياً؛ ستصلك التنبيهات المباشرة داخل هذه الصفحة.'
                    : 'فعّل إشعارات الجهاز لتلقي تنبيه فوري عند إضافة أي عملية أو دفعة جديدة.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {notifPermission === 'default' && (
                <Button variant="primary" size="sm" icon={BellRing} onClick={handleEnableBrowserNotifications}>
                  تفعيل إشعارات الجهاز
                </Button>
              )}
              {unreadNotifications.length > 0 && (
                <Button variant="secondary" size="sm" icon={CheckCheck} onClick={onMarkAllNotificationsRead}>
                  تحديد الكل كمقروء
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {notifications.length === 0 ? (
              <div className="surface-card rounded-2xl overflow-hidden">
                <EmptyState
                  icon={Bell}
                  title="لا توجد إشعارات حالياً"
                  description="عند إضافة عمليات بيع أو دفعات سداد جديدة إلى حسابك ستظهر هنا فوراً."
                  tone="blue"
                />
              </div>
            ) : (
              notifications.map(n => {
                const isPayment = n.kind === 'collection_added';
                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.read) onMarkNotificationRead(n.id);
                    }}
                    className={`rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 transition-colors cursor-pointer ${
                      !n.read
                        ? 'bg-[#E7F4FA] hover:bg-[#D9EEF8]'
                        : 'surface-card hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isPayment
                          ? 'bg-[#E8F6EE] text-[#115332]'
                          : 'bg-[#F2EBF7] text-[#7C4BA0]'
                      }`}
                    >
                      {isPayment ? <Coins className="w-5 h-5" /> : <ShoppingBag className="w-5 h-5" />}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-[#162033]">
                            {n.title || (isPayment ? 'تم تسجيل دفعة سداد جديدة' : 'عملية بيع جديدة')}
                          </p>
                          {!n.read && (
                            <span className="inline-block w-2 h-2 rounded-full bg-[#2596C4]" />
                          )}
                        </div>
                        {typeof n.amount === 'number' && n.amount > 0 && (
                          <span
                            className={`text-xs font-bold px-2.5 py-1 rounded-lg num-tabular ${
                              isPayment
                                ? 'bg-[#E8F6EE] text-[#115332]'
                                : 'bg-white text-[#0D5473]'
                            }`}
                          >
                            {formatCurrency(n.amount, currency)}
                          </span>
                        )}
                      </div>

                      {n.message && (
                        <p className="text-xs sm:text-sm text-[#4B5870] mt-1 leading-relaxed">
                          {n.message}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6E7E96] num-tabular">
                          {formatNotificationTime(n.timestamp)}
                        </span>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            if (!n.read) onMarkNotificationRead(n.id);
                            setActiveTab(isPayment ? 'collections' : 'operations');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2596C4] hover:underline cursor-pointer"
                        >
                          <span>{isPayment ? 'عرض في المدفوعات' : 'عرض في المشتريات'}</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
