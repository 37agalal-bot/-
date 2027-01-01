import React, { useState, useMemo } from 'react';
import {
  Receipt,
  Plus,
  Calendar,
  Search,
  FileText,
  Coins,
  Trash2,
  Edit2,
  X,
  AlertCircle,
} from 'lucide-react';
import { Expense, SupplierInvoice, User as AuthUser } from '../types/index.ts';
import { formatDateDMY, formatCurrency } from '../utils/calculations.ts';
import { Button, SummaryCard, EmptyState, ConfirmDialog, PageHeader } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

interface ExpensesViewProps {
  expenses: Expense[];
  invoices: SupplierInvoice[];
  currentUser: AuthUser | null;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  currency: string;
  expenseCategories: string[];
  mode?: 'expenses' | 'invoices' | 'both';
  onSaveExpense: (expense: Expense) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onSaveInvoice: (invoice: SupplierInvoice) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  expenses,
  invoices,
  currentUser,
  selectedDate,
  setSelectedDate,
  currency,
  expenseCategories,
  mode = 'both',
  onSaveExpense,
  onDeleteExpense,
  onSaveInvoice,
  onDeleteInvoice,
}) => {
  const [internalTab, setInternalTab] = useState<'expenses' | 'invoices'>(
    mode === 'invoices' ? 'invoices' : 'expenses'
  );
  const activeSubTab = mode === 'both' ? internalTab : mode;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<SupplierInvoice | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [expenseError, setExpenseError] = useState('');
  const [invoiceError, setInvoiceError] = useState('');

  const [formExpenseCategory, setFormExpenseCategory] = useState(expenseCategories[0] || 'نقل ومشال');
  const [formExpenseAmount, setFormExpenseAmount] = useState<number | string>('');
  const [formExpenseNotes, setFormExpenseNotes] = useState('');
  const [formExpenseDate, setFormExpenseDate] = useState(selectedDate);

  const [formSupplierName, setFormSupplierName] = useState('');
  const [formInvoiceNumber, setFormInvoiceNumber] = useState('');
  const [formInvoiceAmount, setFormInvoiceAmount] = useState<number | string>('');
  const [formInvoicePaidAmount, setFormInvoicePaidAmount] = useState<number | string>('');
  const [formInvoiceNotes, setFormInvoiceNotes] = useState('');
  const [formInvoiceDate, setFormInvoiceDate] = useState(selectedDate);

  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<string | null>(null);

  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => {
      if (selectedDate && e.date !== selectedDate) return false;
      if (selectedCategoryFilter !== 'all' && e.category !== selectedCategoryFilter) return false;
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        if (!e.category.toLowerCase().includes(s) && !(e.notes || '').toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [expenses, selectedDate, selectedCategoryFilter, searchTerm]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      if (selectedDate && inv.date !== selectedDate) return false;
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        if (
          !inv.supplierName.toLowerCase().includes(s) &&
          !(inv.invoiceNumber || '').toLowerCase().includes(s) &&
          !(inv.notes || '').toLowerCase().includes(s)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [invoices, selectedDate, searchTerm]);

  const totalExpensesToday = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [filteredExpenses]
  );

  const totalInvoicesPaidToday = useMemo(
    () =>
      filteredInvoices.reduce(
        (sum, inv) =>
          sum + (inv.paidAmount !== undefined && inv.paidAmount !== null ? Number(inv.paidAmount) : Number(inv.amount) || 0),
        0
      ),
    [filteredInvoices]
  );

  const handleOpenAddExpense = () => {
    setEditingExpense(null);
    setFormExpenseCategory(expenseCategories[0] || 'نقل ومشال');
    setFormExpenseAmount('');
    setFormExpenseNotes('');
    setFormExpenseDate(selectedDate);
    setExpenseError('');
    setIsExpenseModalOpen(true);
  };

  const handleOpenEditExpense = (exp: Expense) => {
    setEditingExpense(exp);
    setFormExpenseCategory(exp.category);
    setFormExpenseAmount(exp.amount);
    setFormExpenseNotes(exp.notes || '');
    setFormExpenseDate(exp.date);
    setExpenseError('');
    setIsExpenseModalOpen(true);
  };

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError('');
    const amt = Number(formExpenseAmount) || 0;
    if (amt <= 0) {
      setExpenseError('المبلغ يجب أن يكون أكبر من الصفر.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveExpense({
        id: editingExpense ? editingExpense.id : 'exp_' + Date.now(),
        category: formExpenseCategory,
        amount: amt,
        date: formExpenseDate,
        notes: formExpenseNotes.trim(),
        createdAt: editingExpense ? editingExpense.createdAt : new Date().toISOString(),
        createdByUserId: currentUser?.id || 'usr_admin',
        createdByUserName: currentUser?.name || 'المشرف',
      });
      setIsExpenseModalOpen(false);
    } catch (err: any) {
      setExpenseError(err?.message || 'حدث خطأ أثناء حفظ المصروف.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenAddInvoice = () => {
    setEditingInvoice(null);
    setFormSupplierName('');
    setFormInvoiceNumber(`فاتورة-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormInvoiceAmount('');
    setFormInvoicePaidAmount('');
    setFormInvoiceNotes('');
    setFormInvoiceDate(selectedDate);
    setInvoiceError('');
    setIsInvoiceModalOpen(true);
  };

  const handleOpenEditInvoice = (inv: SupplierInvoice) => {
    setEditingInvoice(inv);
    setFormSupplierName(inv.supplierName);
    setFormInvoiceNumber(inv.invoiceNumber || '');
    setFormInvoiceAmount(inv.amount);
    setFormInvoicePaidAmount(inv.paidAmount);
    setFormInvoiceNotes(inv.notes || '');
    setFormInvoiceDate(inv.date);
    setInvoiceError('');
    setIsInvoiceModalOpen(true);
  };

  const handleInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvoiceError('');
    const amt = Number(formInvoiceAmount) || 0;
    const paid = formInvoicePaidAmount === '' ? amt : Number(formInvoicePaidAmount);
    if (amt <= 0) {
      setInvoiceError('إجمالي الفاتورة يجب أن يكون أكبر من الصفر.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveInvoice({
        id: editingInvoice ? editingInvoice.id : 'inv_' + Date.now(),
        supplierName: formSupplierName.trim(),
        invoiceNumber: formInvoiceNumber.trim(),
        amount: amt,
        paidAmount: paid,
        date: formInvoiceDate,
        notes: formInvoiceNotes.trim(),
        createdAt: editingInvoice ? editingInvoice.createdAt : new Date().toISOString(),
        createdByUserId: currentUser?.id || 'usr_admin',
        createdByUserName: currentUser?.name || 'المشرف',
      });
      setIsInvoiceModalOpen(false);
    } catch (err: any) {
      setInvoiceError(err?.message || 'حدث خطأ أثناء حفظ فاتورة المورد.');
    } finally {
      setIsSaving(false);
    }
  };

  const isInvoicesOnly = mode === 'invoices';

  return (
    <div className="space-y-6 page-enter">
      <PageHeader
        title={isInvoicesOnly ? 'فواتير الموردين المدفوعة' : mode === 'expenses' ? 'المصاريف اليومية' : ar.expenses.title}
        subtitle={
          isInvoicesOnly
            ? 'تسجيل ومتابعة فواتير الموردين المسددة وخصمها من رصيد الدرج'
            : 'تسجيل النفقات اليومية وخصمها تلقائياً من صافي اليومية والدرج'
        }
        icon={isInvoicesOnly ? FileText : Receipt}
        tone={isInvoicesOnly ? 'purple' : 'red'}
        actions={
          <>
            <div className="flex items-center gap-2 surface-input rounded-xl px-3 h-10">
              <Calendar className="w-4 h-4 text-[#7C4BA0] shrink-0" />
              <input
                type="date"
                aria-label={ar.expenses.date}
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-[#162033] num-tabular cursor-pointer"
              />
            </div>

            {activeSubTab === 'expenses' ? (
              <Button variant="danger" size="md" icon={Plus} onClick={handleOpenAddExpense}>
                {ar.expenses.addExpense}
              </Button>
            ) : (
              <Button variant="purple" size="md" icon={Plus} onClick={handleOpenAddInvoice}>
                {ar.expenses.addInvoice}
              </Button>
            )}
          </>
        }
      />

      {/* Summary Strip */}
      <div className={`grid grid-cols-1 ${mode === 'both' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}>
        {mode !== 'invoices' && (
          <SummaryCard
            label={ar.expenses.totalExpenses}
            value={formatCurrency(totalExpensesToday, currency)}
            sublabel={`${filteredExpenses.length} بند مصروف اليوم`}
            icon={Receipt}
            tone="red"
          />
        )}
        {mode !== 'expenses' && (
          <SummaryCard
            label={ar.expenses.totalInvoices}
            value={formatCurrency(totalInvoicesPaidToday, currency)}
            sublabel={`${filteredInvoices.length} فاتورة مسددة اليوم`}
            icon={FileText}
            tone="purple"
          />
        )}
        <SummaryCard
          label="إجمالي المخصوم من الدرج"
          value={formatCurrency(totalExpensesToday + totalInvoicesPaidToday, currency)}
          icon={Coins}
          tone="amber"
        />
      </div>

      {/* Optional Sub-Tabs when mode === 'both' */}
      {mode === 'both' && (
        <div className="inline-flex items-center gap-1 p-1.5 bg-[#EEF2F8] rounded-2xl">
          <button
            type="button"
            onClick={() => setInternalTab('expenses')}
            className={`px-4 h-9 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-all ${
              activeSubTab === 'expenses' ? 'bg-white text-[#89212C] shadow-[0_2px_6px_rgba(22,32,51,0.06)]' : 'text-[#4B5870]'
            }`}
          >
            {ar.expenses.expenseTab} ({filteredExpenses.length})
          </button>
          <button
            type="button"
            onClick={() => setInternalTab('invoices')}
            className={`px-4 h-9 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-all ${
              activeSubTab === 'invoices' ? 'bg-white text-[#4A2766] shadow-[0_2px_6px_rgba(22,32,51,0.06)]' : 'text-[#4B5870]'
            }`}
          >
            {ar.expenses.invoicesTab} ({filteredInvoices.length})
          </button>
        </div>
      )}

      {/* Expenses Table */}
      {activeSubTab === 'expenses' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#6E7E96] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="بحث في بنود المصاريف أو الملاحظات..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="surface-input w-full h-10 pr-10 pl-3 rounded-xl text-xs sm:text-sm"
              />
            </div>

            <select
              value={selectedCategoryFilter}
              onChange={e => setSelectedCategoryFilter(e.target.value)}
              className="surface-input h-10 px-3 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <option value="all">كل البنود</option>
              {expenseCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-right text-xs sm:text-sm border-collapse">
              <thead className="sticky top-0 z-10 bg-[#FCEEEF] text-[#89212C]">
                <tr>
                  <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.expenses.category}</th>
                  <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">{ar.expenses.amount}</th>
                  <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">{ar.expenses.date}</th>
                  <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.expenses.notes}</th>
                  <th className="py-3.5 px-3 font-bold text-center w-24 whitespace-nowrap">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState
                        icon={Receipt}
                        title={ar.expenses.emptyExpenses}
                        description="سجّل مصروفات التشغيل والنقل اليومية لحساب صافي اليومية بدقة."
                        actionLabel={ar.expenses.addExpense}
                        actionIcon={Plus}
                        onAction={handleOpenAddExpense}
                        tone="red"
                      />
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((exp, idx) => (
                    <tr key={exp.id} className={`transition-colors hover:bg-[#FCEEEF]/45 ${idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'}`}>
                      <td className="py-3 px-4 font-semibold text-[#162033] whitespace-nowrap">{exp.category}</td>
                      <td className="py-3 px-4 text-center num-tabular font-bold text-[#89212C] bg-[#FCEEEF]/35 whitespace-nowrap">
                        {formatCurrency(exp.amount, currency)}
                      </td>
                      <td className="py-3 px-4 text-center num-tabular text-[#4B5870] whitespace-nowrap">
                        {formatDateDMY(exp.date)}
                      </td>
                      <td className="py-3 px-4 text-[#6E7E96] text-xs break-words">{exp.notes || '—'}</td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditExpense(exp)}
                            title="تعديل"
                            className="w-8 h-8 rounded-lg text-[#2596C4] hover:bg-[#E7F4FA] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingExpenseId(exp.id)}
                            title="حذف"
                            className="w-8 h-8 rounded-lg text-[#C43D4B] hover:bg-[#FCEEEF] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Supplier Invoices Table */}
      {activeSubTab === 'invoices' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#6E7E96] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="بحث باسم المورد أو رقم الفاتورة..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="surface-input w-full h-10 pr-10 pl-3 rounded-xl text-xs sm:text-sm"
              />
            </div>
            <span className="text-xs text-[#6E7E96] num-tabular">{filteredInvoices.length} فاتورة</span>
          </div>

          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-right text-xs sm:text-sm border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F2EBF7] text-[#4A2766]">
                <tr>
                  <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.expenses.invoiceNumber}</th>
                  <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.expenses.supplierName}</th>
                  <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">إجمالي الفاتورة</th>
                  <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">المدفوع من الدرج</th>
                  <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">{ar.expenses.date}</th>
                  <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.expenses.notes}</th>
                  <th className="py-3.5 px-3 font-bold text-center w-24 whitespace-nowrap">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={FileText}
                        title={ar.expenses.emptyInvoices}
                        description="سجّل فواتير الموردين المسددة لتُخصم تلقائياً من رصيد الدرج واليومية."
                        actionLabel={ar.expenses.addInvoice}
                        actionIcon={Plus}
                        onAction={handleOpenAddInvoice}
                        tone="purple"
                      />
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv, idx) => (
                    <tr key={inv.id} className={`transition-colors hover:bg-[#F2EBF7]/50 ${idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'}`}>
                      <td className="py-3 px-4 font-semibold text-[#4A2766] num-tabular whitespace-nowrap">
                        {inv.invoiceNumber || '—'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#162033] whitespace-nowrap">{inv.supplierName}</td>
                      <td className="py-3 px-4 text-center num-tabular text-[#4B5870] whitespace-nowrap">
                        {formatCurrency(inv.amount, currency)}
                      </td>
                      <td className="py-3 px-4 text-center num-tabular font-bold text-[#4A2766] bg-[#F2EBF7]/45 whitespace-nowrap">
                        {formatCurrency(
                          inv.paidAmount !== undefined && inv.paidAmount !== null ? Number(inv.paidAmount) : Number(inv.amount) || 0,
                          currency
                        )}
                      </td>
                      <td className="py-3 px-4 text-center num-tabular text-[#4B5870] whitespace-nowrap">
                        {formatDateDMY(inv.date)}
                      </td>
                      <td className="py-3 px-4 text-[#6E7E96] text-xs break-words">{inv.notes || '—'}</td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditInvoice(inv)}
                            title="تعديل"
                            className="w-8 h-8 rounded-lg text-[#2596C4] hover:bg-[#E7F4FA] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingInvoiceId(inv.id)}
                            title="حذف"
                            className="w-8 h-8 rounded-lg text-[#C43D4B] hover:bg-[#FCEEEF] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expense Modal */}
      {isExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/45 backdrop-blur-[3px]" dir="rtl" onClick={() => setIsExpenseModalOpen(false)}>
          <div className="surface-modal rounded-3xl max-w-md w-full p-6 text-right page-enter" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-[#162033]">
                {editingExpense ? 'تعديل مصروف' : ar.expenses.addExpense}
              </h3>
              <button type="button" onClick={() => setIsExpenseModalOpen(false)} className="w-9 h-9 rounded-xl bg-[#EEF2F8] text-[#4B5870] flex items-center justify-center cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {expenseError && (
              <div className="mb-4 p-3 rounded-xl bg-[#FCEEEF] text-[#89212C] text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{expenseError}</span>
              </div>
            )}
            <form onSubmit={handleExpenseSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.category}</label>
                <select value={formExpenseCategory} onChange={e => setFormExpenseCategory(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm font-medium cursor-pointer">
                  {expenseCategories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.amount}</label>
                <input type="number" step="any" min="0.01" placeholder="0.00" value={formExpenseAmount} onChange={e => setFormExpenseAmount(e.target.value)} required className="surface-input w-full h-10 px-3 rounded-xl text-sm font-bold num-tabular text-[#89212C]" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.date}</label>
                <input type="date" value={formExpenseDate} onChange={e => setFormExpenseDate(e.target.value)} required className="surface-input w-full h-10 px-3 rounded-xl text-sm num-tabular" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.notes}</label>
                <input type="text" placeholder="تفاصيل المصروف..." value={formExpenseNotes} onChange={e => setFormExpenseNotes(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm" />
              </div>
              <div className="flex items-center justify-end gap-2 pt-4">
                <Button variant="secondary" size="md" onClick={() => setIsExpenseModalOpen(false)}>{ar.common.cancel}</Button>
                <Button type="submit" variant="danger" size="md" loading={isSaving}>{editingExpense ? ar.common.save : 'حفظ المصروف'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {isInvoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/45 backdrop-blur-[3px]" dir="rtl" onClick={() => setIsInvoiceModalOpen(false)}>
          <div className="surface-modal rounded-3xl max-w-md w-full p-6 text-right page-enter" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-[#162033]">
                {editingInvoice ? 'تعديل فاتورة مورد' : ar.expenses.addInvoice}
              </h3>
              <button type="button" onClick={() => setIsInvoiceModalOpen(false)} className="w-9 h-9 rounded-xl bg-[#EEF2F8] text-[#4B5870] flex items-center justify-center cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {invoiceError && (
              <div className="mb-4 p-3 rounded-xl bg-[#FCEEEF] text-[#89212C] text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{invoiceError}</span>
              </div>
            )}
            <form onSubmit={handleInvoiceSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.supplierName}</label>
                <input type="text" placeholder="اسم المورد أو الشركة" value={formSupplierName} onChange={e => setFormSupplierName(e.target.value)} required className="surface-input w-full h-10 px-3 rounded-xl text-sm font-medium" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.invoiceNumber}</label>
                <input type="text" placeholder="رقم الفاتورة" value={formInvoiceNumber} onChange={e => setFormInvoiceNumber(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm num-tabular" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">إجمالي الفاتورة</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    placeholder="0.00"
                    value={formInvoiceAmount}
                    onChange={e => {
                      setFormInvoiceAmount(e.target.value);
                      if (!formInvoicePaidAmount) setFormInvoicePaidAmount(e.target.value);
                    }}
                    required
                    className="surface-input w-full h-10 px-3 rounded-xl text-sm font-bold num-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">المدفوع من الدرج</label>
                  <input type="number" step="any" min="0" placeholder="0.00" value={formInvoicePaidAmount} onChange={e => setFormInvoicePaidAmount(e.target.value)} required className="surface-input w-full h-10 px-3 rounded-xl text-sm font-bold num-tabular text-[#4A2766]" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.date}</label>
                <input type="date" value={formInvoiceDate} onChange={e => setFormInvoiceDate(e.target.value)} required className="surface-input w-full h-10 px-3 rounded-xl text-sm num-tabular" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.expenses.notes}</label>
                <input type="text" placeholder="ملاحظات البضاعة..." value={formInvoiceNotes} onChange={e => setFormInvoiceNotes(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm" />
              </div>
              <div className="flex items-center justify-end gap-2 pt-4">
                <Button variant="secondary" size="md" onClick={() => setIsInvoiceModalOpen(false)}>{ar.common.cancel}</Button>
                <Button type="submit" variant="purple" size="md" loading={isSaving}>{editingInvoice ? ar.common.save : 'حفظ الفاتورة'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingExpenseId && (
        <ConfirmDialog
          title="حذف المصروف"
          description={`${ar.common.confirmDelete} سيتم استرجاع المبلغ إلى رصيد الدرج تلقائياً.`}
          onCancel={() => setDeletingExpenseId(null)}
          onConfirm={async () => {
            await onDeleteExpense(deletingExpenseId);
            setDeletingExpenseId(null);
          }}
        />
      )}

      {deletingInvoiceId && (
        <ConfirmDialog
          title="حذف فاتورة المورد"
          description={`${ar.common.confirmDelete} سيتم استرجاع المبلغ المسدد إلى الدرج تلقائياً.`}
          onCancel={() => setDeletingInvoiceId(null)}
          onConfirm={async () => {
            await onDeleteInvoice(deletingInvoiceId);
            setDeletingInvoiceId(null);
          }}
        />
      )}
    </div>
  );
};
