import React, { useState, useMemo } from 'react';
import {
  Users,
  Plus,
  Search,
  FileText,
  KeyRound,
  Printer,
  Download,
  Trash2,
  Edit2,
  X,
  Phone,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Copy,
  Check,
  Upload,
  UserCheck,
  UserX,
  ExternalLink,
  Wallet,
} from 'lucide-react';
import { Customer, Operation, Collection, User, AppSettings, CustomerStatus } from '../types/index.ts';
import {
  formatDateDMY,
  formatCurrency,
  formatNumber,
  buildCustomerStatement,
  toISODateString,
} from '../utils/calculations.ts';
import {
  generateSalt,
  hashPassword,
  generateUsername,
  generateStrongPassword,
  calculatePasswordStrength,
} from '../utils/crypto.ts';
import { exportCustomersListExcel, exportCustomerStatementExcel } from '../utils/excelExport.ts';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { BulkAddCustomersModal } from './BulkAddCustomersModal.tsx';
import { PrintDocumentData } from '../utils/printEngine.ts';
import { Button, SummaryCard, PageHeader, EmptyState, ConfirmDialog } from './ui/DesignSystem.tsx';
import { useToast } from './Toast.tsx';
import { ar } from '../i18n/ar.ts';

interface CustomersViewProps {
  customers: Customer[];
  operations: Operation[];
  collections: Collection[];
  users: User[];
  currentUser: User | null;
  settings: AppSettings;
  currency: string;
  onSaveCustomer: (customer: Customer) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
  onSaveCustomerCredentials: (
    customerId: string,
    username: string,
    passwordHash: string,
    salt: string,
    plainPassword?: string
  ) => Promise<void>;
  onToggleStatus: (customerId: string, status: CustomerStatus) => Promise<void>;
  onResetPassword: (
    customerId: string,
    passwordHash: string,
    salt: string,
    plainPreview: string
  ) => Promise<void>;
  onImportBatch: (customers: Customer[], users: User[]) => Promise<{ added: number; skipped: number }>;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  operations,
  collections,
  users,
  settings,
  currency,
  onSaveCustomer,
  onDeleteCustomer,
  onToggleStatus,
  onResetPassword,
  onImportBatch,
}) => {
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'debit' | 'credit' | 'cleared'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  // Customer Add/Edit Modal
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formInitialBalance, setFormInitialBalance] = useState<number | string>(0);
  const [formNotes, setFormNotes] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formStatus, setFormStatus] = useState<CustomerStatus>('active');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Password Visibility Toggle per row
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New Credentials Display Dialog
  const [createdCredentialsModal, setCreatedCredentialsModal] = useState<{
    customerName: string;
    username: string;
    plainPassword: string;
  } | null>(null);

  // Reset Password Modal
  const [resetModalCustomer, setResetModalCustomer] = useState<Customer | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  // Bulk Add Modal
  const [isBulkAddOpen, setIsBulkAddOpen] = useState(false);

  // Customer Profile & Statement Modal
  const [selectedProfileCustomer, setSelectedProfileCustomer] = useState<Customer | null>(null);
  const [statementFromDate, setStatementFromDate] = useState<string>('');
  const [statementToDate, setStatementToDate] = useState<string>(toISODateString(new Date()));

  // Print Preview Modal
  const [activePrintDocument, setActivePrintDocument] = useState<PrintDocumentData | null>(null);

  // Delete Confirm
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const passwordStrength = useMemo(() => calculatePasswordStrength(formPassword), [formPassword]);

  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (balanceFilter === 'debit' && c.currentBalance <= 0) return false;
      if (balanceFilter === 'credit' && c.currentBalance >= 0) return false;
      if (balanceFilter === 'cleared' && c.currentBalance !== 0) return false;

      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        const matchName = c.name.toLowerCase().includes(s);
        const matchPhone = (c.phone || '').includes(s);
        const matchAddr = (c.address || '').toLowerCase().includes(s);
        const matchUser = (c.username || '').toLowerCase().includes(s);
        if (!matchName && !matchPhone && !matchAddr && !matchUser) return false;
      }
      return true;
    });
  }, [customers, balanceFilter, statusFilter, searchTerm]);

  const metrics = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    let activeCount = 0;
    let suspendedCount = 0;

    for (const c of customers) {
      if (c.currentBalance > 0) totalDebit += c.currentBalance;
      if (c.currentBalance < 0) totalCredit += Math.abs(c.currentBalance);
      if (c.status === 'suspended') suspendedCount++;
      else activeCount++;
    }
    return { totalDebit, totalCredit, count: customers.length, activeCount, suspendedCount };
  }, [customers]);

  const handleOpenAddCustomer = () => {
    setEditingCustomer(null);
    setFormName('');
    setFormPhone('');
    setFormAddress('');
    setFormInitialBalance(0);
    setFormNotes('');
    setFormUsername('');
    setFormPassword('');
    setFormStatus('active');
    setFormError('');
    setIsCustomerModalOpen(true);
  };

  const handleOpenEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setFormName(c.name);
    setFormPhone(c.phone || '');
    setFormAddress(c.address || '');
    setFormInitialBalance(c.initialBalance);
    setFormNotes(c.notes || '');
    setFormUsername(c.username || '');
    setFormPassword('');
    setFormStatus(c.status || 'active');
    setFormError('');
    setIsCustomerModalOpen(true);
  };

  const handleGenerateFormUsername = () => {
    if (!formName.trim()) {
      setFormError('يرجى إدخال اسم العميل أولاً لتوليد اسم المستخدم.');
      return;
    }
    const existing = customers.map(c => c.username).filter(Boolean) as string[];
    setFormUsername(generateUsername(formName.trim(), existing));
  };

  const handleGenerateFormPassword = () => {
    setFormPassword(generateStrongPassword(8));
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formName.trim()) {
      setFormError('يرجى إدخال اسم العميل.');
      return;
    }

    const cleanUsername = formUsername.trim().toLowerCase();
    if (formPassword && !cleanUsername) {
      setFormError('يرجى إدخال اسم المستخدم عند تعيين كلمة مرور للعميل.');
      return;
    }

    if (cleanUsername) {
      const duplicateCustomer = customers.some(
        c => c.username?.trim().toLowerCase() === cleanUsername && (!editingCustomer || c.id !== editingCustomer.id)
      );
      const duplicateUser = users.some(
        u => u.username?.trim().toLowerCase() === cleanUsername && (!editingCustomer || u.customerId !== editingCustomer.id)
      );
      if (duplicateCustomer || duplicateUser) {
        setFormError('اسم المستخدم هذا مستخدم بالفعل لحساب آخر. اختر اسماً فريداً.');
        return;
      }
    }

    const initBal = Number(formInitialBalance) || 0;
    const now = new Date().toISOString();

    let passwordHash = editingCustomer?.passwordHash;
    let salt = editingCustomer?.salt;
    let plainPasswordPreview = editingCustomer?.plainPasswordPreview;

    if (formPassword) {
      if (formPassword.length < 6) {
        setFormError('كلمة المرور يجب ألا تقل عن 6 أحرف.');
        return;
      }
      salt = generateSalt();
      passwordHash = await hashPassword(formPassword, salt);
      plainPasswordPreview = formPassword;
    } else if (cleanUsername && !passwordHash) {
      setFormError('يرجى تعيين كلمة مرور لتفعيل حساب دخول العميل.');
      return;
    }

    setIsSaving(true);
    try {
      const customerToSave: Customer = {
        id: editingCustomer
          ? editingCustomer.id
          : 'cust_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        name: formName.trim(),
        phone: formPhone.trim(),
        address: formAddress.trim(),
        initialBalance: initBal,
        currentBalance: editingCustomer ? editingCustomer.currentBalance : initBal,
        notes: formNotes.trim(),
        createdAt: editingCustomer ? editingCustomer.createdAt : now,
        updatedAt: now,
        hasLoginAccount: Boolean(cleanUsername && passwordHash && salt),
        username: cleanUsername || undefined,
        passwordHash,
        salt,
        status: formStatus,
        plainPasswordPreview,
      };

      // storageService.saveCustomer atomically writes BOTH /customers/{id} and /users/usr_c_{id}
      await onSaveCustomer(customerToSave);

      setIsCustomerModalOpen(false);

      if (formPassword && cleanUsername) {
        setCreatedCredentialsModal({
          customerName: customerToSave.name,
          username: cleanUsername,
          plainPassword: formPassword,
        });
      }
    } catch (err: any) {
      setFormError(err?.message || 'حدث خطأ أثناء حفظ بيانات العميل. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleCustomerStatus = async (c: Customer) => {
    try {
      const nextStatus: CustomerStatus = c.status === 'active' ? 'suspended' : 'active';
      await onToggleStatus(c.id, nextStatus);
    } catch {
      showToast('تعذر تغيير حالة العميل حالياً.', 'error');
    }
  };

  const handleOpenResetPassword = (c: Customer) => {
    setResetModalCustomer(c);
    setResetNewPassword(generateStrongPassword(8));
    setResetError('');
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalCustomer) return;
    setResetError('');

    if (resetNewPassword.length < 6) {
      setResetError('كلمة المرور يجب ألا تقل عن 6 أحرف.');
      return;
    }

    setIsResetting(true);
    try {
      const salt = generateSalt();
      const hash = await hashPassword(resetNewPassword, salt);
      const exactUsername = (
        resetModalCustomer.username || `user_${resetModalCustomer.id}`
      ).trim().toLowerCase();

      await onResetPassword(resetModalCustomer.id, hash, salt, resetNewPassword);

      const updatedCustName = resetModalCustomer.name;
      setResetModalCustomer(null);

      setCreatedCredentialsModal({
        customerName: updatedCustName,
        username: exactUsername,
        plainPassword: resetNewPassword,
      });
    } catch (err: any) {
      setResetError(err?.message || 'تعذر إعادة تعيين كلمة المرور حالياً.');
    } finally {
      setIsResetting(false);
    }
  };

  const profileStatement = useMemo(() => {
    if (!selectedProfileCustomer) return null;
    return buildCustomerStatement(
      selectedProfileCustomer,
      operations,
      collections,
      statementFromDate || undefined,
      statementToDate || undefined
    );
  }, [selectedProfileCustomer, operations, collections, statementFromDate, statementToDate]);

  const handleOpenStatementPrintPreview = (c: Customer) => {
    const statement = buildCustomerStatement(
      c,
      operations,
      collections,
      statementFromDate || undefined,
      statementToDate || undefined
    );

    const doc: PrintDocumentData = {
      type: 'statement',
      title: 'كشف حساب عميل معتمد',
      subtitle: `الفترة من ${statementFromDate ? formatDateDMY(statementFromDate) : 'بداية التعامل'} إلى ${formatDateDMY(statementToDate)}`,
      date: formatDateDMY(statementToDate),
      businessName: settings.businessName,
      businessSubtitle: settings.businessSubtitle,
      businessPhone: settings.phone,
      businessAddress: settings.address,
      currency,
      customerName: c.name,
      customerPhone: c.phone,
      customerAddress: c.address,
      openingBalance: statement.openingBalance,
      periodDebits: statement.periodDebits,
      periodCredits: statement.periodCredits,
      closingBalance: statement.closingBalance,
      columns: [
        { header: 'م', key: 'idx', align: 'center', width: '34px' },
        { header: 'التاريخ', key: 'date', align: 'center', width: '78px' },
        { header: 'البيان والتفاصيل', key: 'desc', align: 'right' },
        { header: 'مدين (سحب)', key: 'debit', align: 'center', width: '76px' },
        { header: 'دائن (سداد)', key: 'credit', align: 'center', width: '76px' },
        { header: 'الرصيد', key: 'balance', align: 'center', width: '82px' },
      ],
      rows: statement.items.map((item, idx) => ({
        idx: idx + 1,
        date: formatDateDMY(item.date),
        desc: item.description,
        debit: item.debit > 0 ? formatNumber(item.debit) : '-',
        credit: item.credit > 0 ? formatNumber(item.credit) : '-',
        balance: formatNumber(item.balance),
      })),
      summaryBoxes: [
        { label: 'إجمالي المسحوبات (مدين)', value: formatCurrency(statement.periodDebits, currency), color: 'rose' },
        { label: 'إجمالي المسدد (دائن)', value: formatCurrency(statement.periodCredits, currency), color: 'emerald' },
        { label: 'الرصيد المستحق النهائي', value: formatCurrency(statement.closingBalance, currency), color: 'purple' },
      ],
      footerNote: settings.a5PrintFooter,
      signatures: ['توقيع واستلام العميل', 'إدارة الحسابات والمالية'],
    };

    setActivePrintDocument(doc);
  };

  const safeCopyText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyPassword = async (id: string, text: string) => {
    const ok = await safeCopyText(text);
    if (ok) {
      setCopiedId(id);
      showToast('تم نسخ كلمة المرور بنجاح.', 'success');
      setTimeout(() => setCopiedId(null), 2000);
    } else {
      showToast('تعذر النسخ تلقائياً، يمكنك تحديد النص ونسخه يدوياً.', 'info');
    }
  };

  const handleExportCustomersExcel = async () => {
    setIsExporting(true);
    try {
      await exportCustomersListExcel({
        businessName: settings.businessName,
        currency,
        customers,
      });
      showToast('تم تصدير سجل العملاء إلى Excel بنجاح.', 'success');
    } catch {
      showToast('تعذر تصدير الملف.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportProfileStatementExcel = async () => {
    if (!selectedProfileCustomer || !profileStatement) return;
    try {
      await exportCustomerStatementExcel({
        businessName: settings.businessName,
        customerName: selectedProfileCustomer.name,
        currency,
        openingBalance: profileStatement.openingBalance,
        closingBalance: profileStatement.closingBalance,
        items: profileStatement.items.map(i => ({
          date: formatDateDMY(i.date),
          time: i.time,
          description: i.description,
          debit: i.debit,
          credit: i.credit,
          balance: i.balance,
        })),
      });
      showToast('تم تصدير كشف حساب العميل بنجاح.', 'success');
    } catch {
      showToast('تعذر تصدير كشف الحساب.', 'error');
    }
  };

  return (
    <div className="space-y-6 page-enter">
      {/* Page Header */}
      <PageHeader
        title={ar.customers.title}
        subtitle="إدارة ملفات العملاء، بيانات الدخول، الأرصدة المستحقة وكشوف الحسابات (مقاس A5)"
        icon={Users}
        tone="purple"
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={Upload}
              onClick={() => setIsBulkAddOpen(true)}
            >
              إضافة جماعية
            </Button>
            <Button
              variant="success"
              size="sm"
              loading={isExporting}
              icon={Download}
              onClick={handleExportCustomersExcel}
            >
              تصدير Excel
            </Button>
            <Button
              variant="purple"
              size="sm"
              icon={Plus}
              onClick={handleOpenAddCustomer}
            >
              {ar.customers.addCustomer}
            </Button>
          </>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          label="إجمالي المديونيات على العملاء"
          value={formatCurrency(metrics.totalDebit, currency)}
          sublabel="رصيد مدين"
          tone="red"
          icon={Wallet}
        />
        <SummaryCard
          label="أرصدة مقدمة لصالح العملاء"
          value={formatCurrency(metrics.totalCredit, currency)}
          sublabel="رصيد دائن"
          tone="green"
          icon={CheckCircle2}
        />
        <SummaryCard
          label="العملاء النشطون"
          value={`${metrics.activeCount}`}
          sublabel={metrics.suspendedCount > 0 ? `${metrics.suspendedCount} موقوف` : 'الكل نشط'}
          tone="blue"
          icon={UserCheck}
        />
        <SummaryCard
          label="إجمالي ملفات العملاء"
          value={`${metrics.count}`}
          sublabel="مسجل بالنظام"
          tone="purple"
          icon={Users}
        />
      </div>

      {/* Filters & Table Card */}
      <div className="surface-card overflow-hidden">
        <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFE]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="البحث بالاسم، رقم الهاتف، العنوان أو اسم المستخدم..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="surface-input w-full pl-3 pr-10 py-2.5 text-xs sm:text-sm text-[#162033]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Status Filter */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-[0_1px_4px_rgba(22,32,51,0.04)]">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  statusFilter === 'all' ? 'bg-[#E7F4FA] text-[#1D7AA3]' : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                الكل
              </button>
              <button
                onClick={() => setStatusFilter('active')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  statusFilter === 'active' ? 'bg-[#E8F6EE] text-[#16834D]' : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                نشط ({metrics.activeCount})
              </button>
              <button
                onClick={() => setStatusFilter('suspended')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  statusFilter === 'suspended' ? 'bg-[#FCEEEF] text-[#C43D4B]' : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                موقوف ({metrics.suspendedCount})
              </button>
            </div>

            {/* Balance Filter */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-[0_1px_4px_rgba(22,32,51,0.04)]">
              <button
                onClick={() => setBalanceFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  balanceFilter === 'all' ? 'bg-[#F2EBF7] text-[#6B3F8D]' : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                كافة الأرصدة
              </button>
              <button
                onClick={() => setBalanceFilter('debit')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  balanceFilter === 'debit' ? 'bg-[#FCEEEF] text-[#C43D4B]' : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                مدين
              </button>
              <button
                onClick={() => setBalanceFilter('cleared')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  balanceFilter === 'cleared' ? 'bg-[#E8F6EE] text-[#16834D]' : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                خالص
              </button>
            </div>
          </div>
        </div>

        {/* Exact Columns: م | الاسم | رقم الهاتف | العنوان | الرصيد الحالي | اسم المستخدم | كلمة المرور | الحالة | إجراءات */}
        <div className="overflow-x-auto max-h-[620px]">
          <table className="w-full text-right text-xs sm:text-sm border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#F2EBF7] text-[#4C2C66]">
                <th className="py-3.5 px-3 font-bold text-center w-12">م</th>
                <th className="py-3.5 px-3.5 font-bold">الاسم</th>
                <th className="py-3.5 px-3 font-bold">رقم الهاتف</th>
                <th className="py-3.5 px-3 font-bold">العنوان</th>
                <th className="py-3.5 px-3 font-bold text-center">الرصيد الحالي</th>
                <th className="py-3.5 px-3 font-bold text-center">اسم المستخدم</th>
                <th className="py-3.5 px-3 font-bold text-center">كلمة المرور</th>
                <th className="py-3.5 px-3 font-bold text-center">الحالة</th>
                <th className="py-3.5 px-3 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6">
                    <EmptyState
                      icon={Users}
                      title="لا توجد سجلات عملاء مطابقة"
                      description="ابدأ بإضافة أول عميل يدوياً أو استورد قائمة عملائك دفعة واحدة من ملف Excel."
                      tone="purple"
                      actionLabel="إضافة أول عميل"
                      actionIcon={Plus}
                      onAction={handleOpenAddCustomer}
                    />
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((cust, idx) => {
                  const isDebit = cust.currentBalance > 0;
                  const isCredit = cust.currentBalance < 0;
                  const isSuspended = cust.status === 'suspended';
                  const isPasswordRevealed = revealedPasswords[cust.id] || false;

                  return (
                    <tr
                      key={cust.id}
                      className={`transition-colors hover:bg-[#EEF5FC] ${
                        isSuspended
                          ? 'bg-[#F4F6FB] opacity-75'
                          : idx % 2 === 1
                          ? 'bg-[#F8FAFE]'
                          : 'bg-white'
                      }`}
                    >
                      <td className="py-3 px-3 text-center num-tabular font-bold text-[#9A6A00] bg-[#FEF6DF]/60">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-3.5 font-bold text-[#162033]">
                        <button
                          onClick={() => {
                            setSelectedProfileCustomer(cust);
                            setStatementFromDate('');
                            setStatementToDate(toISODateString(new Date()));
                          }}
                          className="text-right hover:text-[#6B3F8D] flex flex-col cursor-pointer group"
                        >
                          <span className="flex items-center gap-1.5">
                            <span>{cust.name}</span>
                            <ExternalLink className="w-3 h-3 text-[#7C8AA0] opacity-0 group-hover:opacity-100 transition-opacity" />
                          </span>
                          {cust.notes && (
                            <span className="text-[11px] text-[#7C8AA0] font-normal truncate max-w-xs">
                              {cust.notes}
                            </span>
                          )}
                        </button>
                      </td>

                      <td className="py-3 px-3 num-tabular text-[#5B6B84] text-xs">
                        {cust.phone ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-[#7C8AA0]" />
                            {cust.phone}
                          </span>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-[#5B6B84] text-xs">
                        {cust.address ? (
                          <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                            <MapPin className="w-3 h-3 text-[#7C8AA0] shrink-0" />
                            <span className="truncate">{cust.address}</span>
                          </span>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center num-tabular whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-xl text-xs font-bold ${
                            isDebit
                              ? 'bg-[#FCEEEF] text-[#C43D4B]'
                              : isCredit
                              ? 'bg-[#E8F6EE] text-[#16834D]'
                              : 'bg-[#EEF2F9] text-[#5B6B84]'
                          }`}
                        >
                          {formatCurrency(cust.currentBalance, currency)}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center num-tabular text-xs">
                        {cust.username ? (
                          <span className="bg-[#EEF2F9] px-2.5 py-1 rounded-lg font-bold text-[#334155]">
                            {cust.username}
                          </span>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center num-tabular text-xs">
                        {cust.hasLoginAccount || cust.username ? (
                          <div className="inline-flex items-center gap-1 bg-[#F4F6FB] px-2 py-1 rounded-xl">
                            <span className="text-[#334155] select-all px-1">
                              {isPasswordRevealed && cust.plainPasswordPreview
                                ? cust.plainPasswordPreview
                                : '••••••'}
                            </span>

                            {cust.plainPasswordPreview && (
                              <button
                                onClick={() =>
                                  setRevealedPasswords(prev => ({ ...prev, [cust.id]: !prev[cust.id] }))
                                }
                                title={isPasswordRevealed ? 'إخفاء' : 'إظهار كلمة المرور'}
                                className="text-[#5B6B84] hover:text-[#162033] p-1 rounded-lg hover:bg-white cursor-pointer"
                              >
                                {isPasswordRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            )}

                            {cust.plainPasswordPreview && (
                              <button
                                onClick={() => handleCopyPassword(cust.id, cust.plainPasswordPreview!)}
                                title="نسخ كلمة المرور"
                                className="text-[#5B6B84] hover:text-[#6B3F8D] p-1 rounded-lg hover:bg-white cursor-pointer"
                              >
                                {copiedId === cust.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#16834D]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}

                            <button
                              onClick={() => handleOpenResetPassword(cust)}
                              title="إعادة تعيين كلمة المرور"
                              className="text-[#7C4BA0] hover:bg-white p-1 rounded-lg cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => handleOpenEditCustomer(cust)}
                            className="text-[11px] text-[#6B3F8D] bg-[#F2EBF7] hover:bg-[#E8DDF1] px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors"
                          >
                            + تعيين دخول
                          </button>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => handleToggleCustomerStatus(cust)}
                          title="اضغط لتبديل الحالة"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                            isSuspended
                              ? 'bg-[#FCEEEF] text-[#C43D4B] hover:bg-[#F8DFE2]'
                              : 'bg-[#E8F6EE] text-[#16834D] hover:bg-[#D5EFE0]'
                          }`}
                        >
                          {isSuspended ? (
                            <>
                              <UserX className="w-3 h-3" />
                              <span>موقوف</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3" />
                              <span>نشط</span>
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenStatementPrintPreview(cust)}
                            title="معاينة وطباعة كشف الحساب A5"
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[#E7F4FA] text-[#1D7AA3] hover:bg-[#D5ECFA] transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>كشف</span>
                          </button>
                          <button
                            onClick={() => handleOpenEditCustomer(cust)}
                            title="تعديل بيانات العميل"
                            className="p-1.5 rounded-xl text-[#5B6B84] hover:text-[#1D7AA3] hover:bg-[#E7F4FA] transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeletingId(cust.id)}
                            title="حذف العميل"
                            className="p-1.5 rounded-xl text-[#5B6B84] hover:text-[#C43D4B] hover:bg-[#FCEEEF] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      {isCustomerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/40 backdrop-blur-[2px]"
          dir="rtl"
        >
          <div className="surface-modal max-w-lg w-full p-6 text-right max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4">
              <h3 className="text-lg font-bold text-[#162033] flex items-center gap-2">
                <Users className="w-5 h-5 text-[#7C4BA0]" />
                {editingCustomer ? ar.customers.editCustomer : ar.customers.addCustomer}
              </h3>
              <button
                onClick={() => setIsCustomerModalOpen(false)}
                aria-label="إغلاق"
                className="p-2 rounded-xl bg-[#F4F6FB] text-[#5B6B84] hover:text-[#162033] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCustomerSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  الاسم الكامل أو اسم المحل التجاري *
                </label>
                <input
                  type="text"
                  placeholder="مثال: شركة النور للتجارة"
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  required
                  className="surface-input w-full px-3.5 py-2.5 text-sm font-bold text-[#162033]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">رقم الهاتف</label>
                  <input
                    type="tel"
                    placeholder="010xxxxxxxx"
                    value={formPhone}
                    onChange={e => setFormPhone(e.target.value)}
                    className="surface-input w-full px-3.5 py-2.5 text-sm num-tabular text-[#162033]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    الرصيد الافتتاحي ({currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="0.00"
                    value={formInitialBalance}
                    onChange={e => setFormInitialBalance(e.target.value)}
                    className="surface-input w-full px-3.5 py-2.5 text-sm num-tabular font-bold text-[#162033]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">العنوان أو الموقع</label>
                <input
                  type="text"
                  placeholder="المدينة، الشارع، السوق..."
                  value={formAddress}
                  onChange={e => setFormAddress(e.target.value)}
                  className="surface-input w-full px-3.5 py-2.5 text-sm text-[#162033]"
                />
              </div>

              {/* Login Credentials */}
              <div className="p-4 bg-[#F2EBF7]/70 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#4C2C66] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    بيانات حساب الدخول للعميل (اختياري)
                  </span>
                  <span className="text-[11px] text-[#6B3F8D] bg-white px-2.5 py-0.5 rounded-lg font-bold">
                    للقراءة فقط
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-[#334155]">اسم المستخدم:</label>
                      <button
                        type="button"
                        onClick={handleGenerateFormUsername}
                        className="text-[11px] text-[#6B3F8D] font-bold hover:underline cursor-pointer"
                      >
                        توليد تلقائي
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="username"
                      value={formUsername}
                      onChange={e => setFormUsername(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white rounded-xl num-tabular text-[#162033]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-[#334155]">
                        {editingCustomer ? 'تغيير كلمة المرور:' : 'كلمة المرور:'}
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerateFormPassword}
                        className="text-[11px] text-[#6B3F8D] font-bold hover:underline cursor-pointer"
                      >
                        توليد قوية
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder={editingCustomer ? 'اتركه فارغاً للإبقاء' : 'كلمة المرور'}
                      value={formPassword}
                      onChange={e => setFormPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white rounded-xl num-tabular text-[#162033]"
                    />
                  </div>
                </div>

                {formPassword && (
                  <div className="text-[11px] flex items-center justify-between">
                    <span className="text-[#5B6B84]">قوة كلمة المرور:</span>
                    <span className={`font-bold ${passwordStrength.color}`}>{passwordStrength.label}</span>
                  </div>
                )}
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">حالة الحساب</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFormStatus('active')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      formStatus === 'active'
                        ? 'bg-[#E8F6EE] text-[#16834D]'
                        : 'bg-[#F4F6FB] text-[#5B6B84]'
                    }`}
                  >
                    نشط (فعال)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormStatus('suspended')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      formStatus === 'suspended'
                        ? 'bg-[#FCEEEF] text-[#C43D4B]'
                        : 'bg-[#F4F6FB] text-[#5B6B84]'
                    }`}
                  >
                    موقوف (مجمد)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">ملاحظات إضافية</label>
                <input
                  type="text"
                  placeholder="ملاحظات حول طريقة السداد، الهاتف البديل..."
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  className="surface-input w-full px-3.5 py-2.5 text-sm text-[#162033]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setIsCustomerModalOpen(false)}>
                  إلغاء
                </Button>
                <Button type="submit" variant="purple" size="sm" loading={isSaving}>
                  {editingCustomer ? 'تحديث البيانات' : 'حفظ بيانات العميل'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetModalCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/40 backdrop-blur-[2px]"
          dir="rtl"
        >
          <div className="surface-modal max-w-md w-full p-6 text-right">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-bold text-[#162033] flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#7C4BA0]" />
                <span>إعادة تعيين كلمة مرور: {resetModalCustomer.name}</span>
              </h3>
              <button
                onClick={() => setResetModalCustomer(null)}
                aria-label="إغلاق"
                className="p-2 rounded-xl bg-[#F4F6FB] text-[#5B6B84] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="mb-3 p-3 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetError}</span>
              </div>
            )}

            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  كلمة المرور الجديدة
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={resetNewPassword}
                    onChange={e => setResetNewPassword(e.target.value)}
                    required
                    className="surface-input w-full pl-24 pr-3.5 py-2.5 text-sm num-tabular font-bold text-[#162033]"
                  />
                  <button
                    type="button"
                    onClick={() => setResetNewPassword(generateStrongPassword(8))}
                    className="absolute left-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-[#F2EBF7] text-[#6B3F8D] text-[11px] font-bold cursor-pointer"
                  >
                    توليد أخرى
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setResetModalCustomer(null)}>
                  إلغاء
                </Button>
                <Button type="submit" variant="purple" size="sm" loading={isResetting}>
                  تأكيد وحفظ
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Copyable Credentials Dialog */}
      {createdCredentialsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/40 backdrop-blur-[2px]"
          dir="rtl"
        >
          <div className="surface-modal max-w-md w-full p-6 text-right">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#E8F6EE] text-[#16834D] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[#162033]">تم تعيين بيانات دخول العميل</h3>
                <p className="text-xs text-[#5B6B84]">يمكنك نسخ البيانات لتسليمها للعميل مباشرة</p>
              </div>
            </div>

            <div className="mt-4 p-4 bg-[#F4F6FB] rounded-2xl space-y-2.5 text-xs">
              <div className="flex justify-between items-center py-1">
                <span className="text-[#5B6B84]">اسم العميل:</span>
                <span className="font-bold text-[#162033]">{createdCredentialsModal.customerName}</span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-[#5B6B84]">اسم المستخدم:</span>
                <span className="num-tabular font-bold text-[#6B3F8D] select-all">
                  {createdCredentialsModal.username}
                </span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-[#5B6B84]">كلمة المرور:</span>
                <span className="num-tabular font-bold text-[#16834D] text-sm select-all">
                  {createdCredentialsModal.plainPassword}
                </span>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <Button
                variant="purple"
                size="sm"
                className="flex-1"
                icon={copiedId === 'modal_cred' ? Check : Copy}
                onClick={async () => {
                  const text = `بيانات الدخول إلى حسابك لدى ${settings.businessName}:\nالعميل: ${createdCredentialsModal.customerName}\nاسم المستخدم: ${createdCredentialsModal.username}\nكلمة المرور: ${createdCredentialsModal.plainPassword}`;
                  const ok = await safeCopyText(text);
                  if (ok) {
                    setCopiedId('modal_cred');
                    showToast('تم نسخ بيانات الدخول.', 'success');
                    setTimeout(() => setCopiedId(null), 2000);
                  } else {
                    showToast('تعذر النسخ تلقائياً، يمكنك تحديد البيانات ونسخها يدوياً.', 'info');
                  }
                }}
              >
                {copiedId === 'modal_cred' ? 'تم النسخ' : 'نسخ بيانات الدخول'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setCreatedCredentialsModal(null)}>
                إغلاق
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Profile & Statement Modal */}
      {selectedProfileCustomer && profileStatement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#162033]/40 backdrop-blur-[2px]"
          dir="rtl"
        >
          <div className="surface-modal max-w-4xl w-full p-5 sm:p-6 text-right max-h-[92vh] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#F2EBF7] text-[#7C4BA0] flex items-center justify-center font-bold text-lg shrink-0">
                  {selectedProfileCustomer.name.charAt(0)}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#162033] flex items-center gap-2">
                    <span>{selectedProfileCustomer.name}</span>
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded-lg font-bold ${
                        selectedProfileCustomer.status === 'suspended'
                          ? 'bg-[#FCEEEF] text-[#C43D4B]'
                          : 'bg-[#E8F6EE] text-[#16834D]'
                      }`}
                    >
                      {selectedProfileCustomer.status === 'suspended' ? 'موقوف' : 'نشط'}
                    </span>
                  </h3>
                  <p className="text-xs text-[#5B6B84] mt-0.5">
                    هاتف: {selectedProfileCustomer.phone || 'غير مسجل'} • العنوان: {selectedProfileCustomer.address || 'غير محدد'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="success"
                  size="sm"
                  icon={Download}
                  onClick={handleExportProfileStatementExcel}
                >
                  Excel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={Printer}
                  onClick={() => handleOpenStatementPrintPreview(selectedProfileCustomer)}
                >
                  طباعة / صورة A5
                </Button>
                <button
                  onClick={() => setSelectedProfileCustomer(null)}
                  aria-label="إغلاق"
                  className="p-2 rounded-xl bg-[#F4F6FB] text-[#5B6B84] hover:text-[#162033] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Date Range */}
            <div className="p-3.5 bg-[#F4F6FB] rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-[#334155]">فترة الكشف:</span>
                <div className="flex items-center gap-1.5">
                  <label className="text-[#5B6B84]">من:</label>
                  <input
                    type="date"
                    value={statementFromDate}
                    onChange={e => setStatementFromDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-white rounded-xl text-xs num-tabular text-[#162033]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="text-[#5B6B84]">إلى:</label>
                  <input
                    type="date"
                    value={statementToDate}
                    onChange={e => setStatementToDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-white rounded-xl text-xs num-tabular text-[#162033]"
                  />
                </div>
                {statementFromDate && (
                  <button
                    onClick={() => {
                      setStatementFromDate('');
                      setStatementToDate(toISODateString(new Date()));
                    }}
                    className="text-xs text-[#6B3F8D] font-bold hover:underline cursor-pointer"
                  >
                    عرض الكل
                  </button>
                )}
              </div>

              <div className="num-tabular text-xs font-bold text-[#162033]">
                الرصيد النهائي: {formatCurrency(profileStatement.closingBalance, currency)}
              </div>
            </div>

            {/* Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 text-center">
              <div className="bg-[#F4F6FB] p-3.5 rounded-2xl">
                <span className="text-[11px] text-[#5B6B84] font-semibold block">الرصيد الافتتاحي</span>
                <span className="font-bold num-tabular text-[#162033] text-sm mt-1 block">
                  {formatCurrency(profileStatement.openingBalance, currency)}
                </span>
              </div>
              <div className="bg-[#FCEEEF] p-3.5 rounded-2xl">
                <span className="text-[11px] text-[#B02E3B] font-semibold block">إجمالي المسحوبات (مدين)</span>
                <span className="font-bold num-tabular text-[#C43D4B] text-sm mt-1 block">
                  {formatCurrency(profileStatement.periodDebits, currency)}
                </span>
              </div>
              <div className="bg-[#E8F6EE] p-3.5 rounded-2xl">
                <span className="text-[11px] text-[#11683D] font-semibold block">إجمالي المدفوعات (دائن)</span>
                <span className="font-bold num-tabular text-[#16834D] text-sm mt-1 block">
                  {formatCurrency(profileStatement.periodCredits, currency)}
                </span>
              </div>
            </div>

            {/* Transactions Table */}
            <div className="mt-4 rounded-2xl overflow-hidden bg-white shadow-[0_2px_12px_rgba(22,32,51,0.05)]">
              <div className="bg-[#E7F4FA] px-4 py-2.5 font-bold text-xs text-[#1D7AA3]">
                سجل الحركات والمعاملات ({profileStatement.items.length} حركة)
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#F2EBF7] text-[#4C2C66]">
                    <tr>
                      <th className="py-2.5 px-2.5 text-center w-10 font-bold">م</th>
                      <th className="py-2.5 px-2.5 font-bold">التاريخ</th>
                      <th className="py-2.5 px-3 font-bold">البيان والتفاصيل</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">مدين</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">دائن</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">الرصيد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profileStatement.items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[#7C8AA0]">
                          لا توجد حركات مسجلة للعميل خلال هذه الفترة.
                        </td>
                      </tr>
                    ) : (
                      profileStatement.items.map((item, i) => (
                        <tr
                          key={item.id}
                          className={`hover:bg-[#EEF5FC] ${i % 2 === 1 ? 'bg-[#F8FAFE]' : 'bg-white'}`}
                        >
                          <td className="py-2.5 px-2.5 text-center num-tabular text-[#7C8AA0] font-bold">{i + 1}</td>
                          <td className="py-2.5 px-2.5 num-tabular whitespace-nowrap text-[#5B6B84]">
                            {formatDateDMY(item.date)}
                          </td>
                          <td className="py-2.5 px-3 text-[#162033] font-semibold">{item.description}</td>
                          <td className="py-2.5 px-2.5 text-center num-tabular text-[#C43D4B] font-bold">
                            {item.debit > 0 ? formatNumber(item.debit) : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-center num-tabular text-[#16834D] font-bold">
                            {item.credit > 0 ? formatNumber(item.credit) : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-center num-tabular font-bold text-[#162033]">
                            {formatNumber(item.balance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Add Customers Modal */}
      {isBulkAddOpen && (
        <BulkAddCustomersModal
          existingCustomers={customers}
          existingUsers={users}
          businessName={settings.businessName}
          currency={currency}
          onImportBatch={onImportBatch}
          onClose={() => setIsBulkAddOpen(false)}
        />
      )}

      {/* Print Preview Modal */}
      {activePrintDocument && (
        <PrintPreviewModal
          documentData={activePrintDocument}
          onClose={() => setActivePrintDocument(null)}
        />
      )}

      {/* Delete Confirm Dialog */}
      {deletingId && (
        <ConfirmDialog
          title="حذف ملف العميل"
          description={`${ar.common.confirmDelete} سيتم حذف العميل وحساب دخوله إن وجد وتوثيق العملية في سجل الرقابة.`}
          confirmLabel="تأكيد الحذف"
          onCancel={() => setDeletingId(null)}
          onConfirm={async () => {
            await onDeleteCustomer(deletingId);
            setDeletingId(null);
          }}
        />
      )}
    </div>
  );
};
