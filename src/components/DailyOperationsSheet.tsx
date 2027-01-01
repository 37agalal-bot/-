import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Search,
  ArrowUpDown,
  Lock,
  Edit2,
  Trash2,
  Calendar,
  ShoppingBag,
  CreditCard,
  Banknote,
  X,
  UserPlus,
  AlertCircle,
  Printer,
  FileSpreadsheet,
  Truck,
  Layers,
  ClipboardPaste,
} from 'lucide-react';
import { Operation, Customer, User, OperationType, Collection, AppSettings } from '../types/index.ts';
import { formatDateDMY, formatCurrency, formatNumber, calculateOperationTotal } from '../utils/calculations.ts';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { BulkPasteOperationsModal, BulkPasteOperationsPanel } from './BulkPasteOperationsModal.tsx';
import { PrintDocumentData } from '../utils/printEngine.ts';
import { exportDailySalesExcel } from '../utils/excelExport.ts';
import { Button, SummaryCard, EmptyState, ConfirmDialog, PageHeader } from './ui/DesignSystem.tsx';
import { useToast } from './Toast.tsx';
import { ar } from '../i18n/ar.ts';

interface DailyOperationsSheetProps {
  operations: Operation[];
  allOperations?: Operation[];
  collections?: Collection[];
  customers: Customer[];
  currentUser: User | null;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  isDayClosed: boolean;
  currency: string;
  settings?: AppSettings;
  autoOpenAdd?: boolean;
  onAutoOpenHandled?: () => void;
  onSaveOperation: (op: Operation) => Promise<void>;
  onSaveOperationsBatch?: (newOps: Operation[], newCustomers: Customer[]) => Promise<void>;
  onDeleteOperation: (id: string) => Promise<void>;
  onAddNewCustomerQuick: (name: string, phone?: string) => Promise<Customer>;
}

export const DailyOperationsSheet: React.FC<DailyOperationsSheetProps> = ({
  operations,
  allOperations,
  collections = [],
  customers,
  currentUser,
  selectedDate,
  setSelectedDate,
  isDayClosed,
  currency,
  settings,
  autoOpenAdd,
  onAutoOpenHandled,
  onSaveOperation,
  onSaveOperationsBatch,
  onDeleteOperation,
  onAddNewCustomerQuick,
}) => {
  const { showToast } = useToast();

  // Filters & sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState<string>('all');
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState<string>('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<keyof Operation>('rowNumber');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Modals & loading
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'single' | 'bulk'>('single');
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [editingOperation, setEditingOperation] = useState<Operation | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [activePrintDoc, setActivePrintDoc] = useState<PrintDocumentData | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form State
  const [formRowNumber, setFormRowNumber] = useState<number>(1);
  const [formVehicle, setFormVehicle] = useState<string>('سيارة 1');
  const [formCustomerId, setFormCustomerId] = useState<string>('');
  const [formCustomerSearch, setFormCustomerSearch] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formQuantity, setFormQuantity] = useState<number | string>(1);
  const [formPrice, setFormPrice] = useState<number | string>('');
  const [formType, setFormType] = useState<OperationType>('credit');
  const [showQuickCustomerAdd, setShowQuickCustomerAdd] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [formError, setFormError] = useState('');

  const vehicleOptions = useMemo(() => {
    const defaultList = ['سيارة 1', 'سيارة جامبو 1', 'بيك أب 2'];
    const usedVehicles = operations.map(o => o.cartVehicle).filter(Boolean);
    return Array.from(new Set([...defaultList, ...usedVehicles]));
  }, [operations]);

  const formCalculatedTotal = useMemo(
    () => calculateOperationTotal(Number(formQuantity) || 0, Number(formPrice) || 0),
    [formQuantity, formPrice]
  );

  const nextRowNumber = useMemo(() => {
    if (operations.length === 0) return 1;
    return Math.max(...operations.map(o => o.rowNumber || 0)) + 1;
  }, [operations]);

  const handleOpenAdd = () => {
    setEditingOperation(null);
    setAddMode('single');
    setFormRowNumber(nextRowNumber);
    setFormVehicle(vehicleOptions[0] || 'سيارة 1');
    const firstActive = customers.find(c => c.status !== 'suspended');
    setFormCustomerId(firstActive?.id || customers[0]?.id || '');
    setFormCustomerSearch('');
    setFormDescription('');
    setFormNotes('');
    setFormQuantity(1);
    setFormPrice('');
    setFormType('credit');
    setShowQuickCustomerAdd(false);
    setFormError('');
    setIsModalOpen(true);
  };

  // Trigger from mobile Floating Action Button or Dashboard quick action
  useEffect(() => {
    if (autoOpenAdd) {
      handleOpenAdd();
      onAutoOpenHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenAdd]);

  const handleOpenEdit = (op: Operation) => {
    setEditingOperation(op);
    setFormRowNumber(op.rowNumber);
    setFormVehicle(op.cartVehicle);
    setFormCustomerId(op.customerId);
    setFormCustomerSearch('');
    setFormDescription(op.description);
    setFormNotes(op.notes || '');
    setFormQuantity(op.quantity);
    setFormPrice(op.price);
    setFormType(op.type);
    setShowQuickCustomerAdd(false);
    setFormError('');
    setIsModalOpen(true);
  };

  const toggleSort = (field: keyof Operation) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const filteredOperations = useMemo(() => {
    return operations
      .filter(op => {
        if (searchTerm) {
          const s = searchTerm.toLowerCase();
          if (
            !op.customerName.toLowerCase().includes(s) &&
            !op.description.toLowerCase().includes(s) &&
            !(op.cartVehicle || '').toLowerCase().includes(s) &&
            !(op.notes || '').toLowerCase().includes(s)
          ) {
            return false;
          }
        }
        if (selectedVehicle !== 'all' && op.cartVehicle !== selectedVehicle) return false;
        if (selectedCustomerFilter !== 'all' && op.customerId !== selectedCustomerFilter) return false;
        if (selectedTypeFilter !== 'all' && op.type !== selectedTypeFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const valA = a[sortField];
        const valB = b[sortField];
        if (valA === undefined) return 1;
        if (valB === undefined) return -1;
        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortOrder === 'asc' ? valA - valB : valB - valA;
        }
        return sortOrder === 'asc'
          ? String(valA).localeCompare(String(valB))
          : String(valB).localeCompare(String(valA));
      });
  }, [operations, searchTerm, selectedVehicle, selectedCustomerFilter, selectedTypeFilter, sortField, sortOrder]);

  const totalPages = Math.ceil(filteredOperations.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedOperations = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredOperations.slice(start, start + pageSize);
  }, [filteredOperations, safeCurrentPage, pageSize]);

  const summary = useMemo(() => {
    let totalQty = 0;
    let totalAmount = 0;
    let totalCash = 0;
    let totalCredit = 0;
    for (const op of operations) {
      totalQty += Number(op.quantity) || 0;
      totalAmount += Number(op.total) || 0;
      if (op.type === 'cash') totalCash += Number(op.total) || 0;
      else totalCredit += Number(op.total) || 0;
    }
    return { totalQty, totalAmount, totalCash, totalCredit };
  }, [operations]);

  const filteredCustomersForSelect = useMemo(() => {
    if (!formCustomerSearch.trim()) return customers;
    const s = formCustomerSearch.toLowerCase();
    return customers.filter(c => c.name.toLowerCase().includes(s) || (c.phone || '').includes(s));
  }, [customers, formCustomerSearch]);

  const handleQuickAddCustomer = async () => {
    if (!newCustName.trim()) {
      setFormError('يرجى إدخال اسم العميل الجديد.');
      return;
    }
    setIsQuickAdding(true);
    try {
      const created = await onAddNewCustomerQuick(newCustName.trim(), newCustPhone.trim());
      setFormCustomerId(created.id);
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCustomerAdd(false);
      setFormError('');
    } catch (err: any) {
      setFormError(err?.message || 'تعذر إضافة العميل الجديد.');
    } finally {
      setIsQuickAdding(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formCustomerId) {
      setFormError('يرجى اختيار العميل من القائمة.');
      return;
    }
    const customer = customers.find(c => c.id === formCustomerId);
    if (!customer) {
      setFormError('العميل المحدد غير موجود.');
      return;
    }
    if (customer.status === 'suspended') {
      setFormError('حساب هذا العميل موقوف. لا يمكن تسجيل عمليات مبيع لحساب موقوف.');
      return;
    }
    if (!formDescription.trim()) {
      setFormError('يرجى كتابة البيان أو الصنف.');
      return;
    }

    const qty = Number(formQuantity);
    const prc = Number(formPrice);
    if (!qty || qty <= 0) {
      setFormError('العدد يجب أن يكون أكبر من الصفر.');
      return;
    }
    if (isNaN(prc) || prc < 0) {
      setFormError('السعر لا يمكن أن يكون سالباً.');
      return;
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const operationToSave: Operation = {
      id: editingOperation ? editingOperation.id : 'op_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      rowNumber: Number(formRowNumber) || 1,
      cartVehicle: formVehicle.trim() || 'سيارة 1',
      customerId: customer.id,
      customerName: customer.name,
      description: formDescription.trim(),
      notes: formNotes.trim(),
      quantity: qty,
      price: prc,
      total: calculateOperationTotal(qty, prc),
      type: formType,
      date: selectedDate,
      time: editingOperation ? editingOperation.time : timeStr,
      createdAt: editingOperation ? editingOperation.createdAt : now.toISOString(),
      createdByUserId: currentUser?.id || 'usr_admin',
      createdByUserName: currentUser?.name || 'المشرف',
    };

    setIsSaving(true);
    try {
      await onSaveOperation(operationToSave);
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'حدث خطأ أثناء حفظ العملية.');
    } finally {
      setIsSaving(false);
    }
  };

  // Export styled RTL ExcelJS workbook ("أعمال المبيع")
  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportDailySalesExcel(
        filteredOperations,
        settings?.businessName || 'المنشأة التجارية',
        selectedDate,
        currency
      );
      showToast('تم تصدير ملف أعمال المبيع بنجاح (ExcelJS RTL).', 'success');
    } catch (err) {
      console.error(err);
      showToast('تعذر تصدير ملف Excel.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Build redesigned A5 Invoice matching EXACT column order:
  // التاريخ | عربية | اسم الفرد | البيان | ملاحظات | العدد | السعر | الناتج
  const handleOpenInvoicePreview = (forCustomerId?: string) => {
    const targetCustomer = forCustomerId ? customers.find(c => c.id === forCustomerId) : undefined;
    const invoiceOps = forCustomerId
      ? filteredOperations.filter(o => o.customerId === forCustomerId)
      : filteredOperations;

    const invoiceTotal = invoiceOps.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const invoiceCashPaid = invoiceOps
      .filter(o => o.type === 'cash')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    let previousBalance = 0;
    let paidAmount = invoiceCashPaid;

    if (targetCustomer) {
      const sourceOps = allOperations || operations;
      const priorCredit = sourceOps
        .filter(o => o.customerId === targetCustomer.id && o.type === 'credit' && o.date < selectedDate)
        .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      const priorCols = collections
        .filter(c => c.customerId === targetCustomer.id && c.date < selectedDate)
        .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
      previousBalance = targetCustomer.initialBalance + priorCredit - priorCols;

      const todayCols = collections
        .filter(c => c.customerId === targetCustomer.id && c.date === selectedDate)
        .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
      paidAmount = invoiceCashPaid + todayCols;
    }

    const remainingBalance = previousBalance + invoiceTotal - paidAmount;

    const doc: PrintDocumentData = {
      type: 'invoice',
      title: targetCustomer ? 'فاتورة مبيعات' : 'فاتورة أعمال المبيع',
      invoiceNumber: `INV-${selectedDate.replace(/-/g, '')}`,
      date: formatDateDMY(selectedDate),
      businessName: settings?.businessName || 'المنشأة التجارية',
      businessSubtitle: settings?.businessSubtitle,
      phone: settings?.phone,
      address: settings?.address,
      currency,
      customerName: targetCustomer?.name || 'كشف عمليات اليوم',
      customerPhone: targetCustomer?.phone,
      customerAddress: targetCustomer?.address,
      customerAccountNote: targetCustomer
        ? targetCustomer.status === 'suspended'
          ? 'حساب موقوف'
          : 'حساب عميل نشط'
        : `${invoiceOps.length} عملية مسجلة`,
      columns: [
        { header: 'التاريخ', key: 'date', align: 'center', width: '11%' },
        { header: 'عربية', key: 'cart', align: 'center', width: '10%' },
        { header: 'اسم الفرد', key: 'customer', align: 'right', width: '14%' },
        { header: 'البيان', key: 'desc', align: 'right', width: '19%' },
        { header: 'ملاحظات', key: 'notes', align: 'right', width: '14%' },
        { header: 'العدد', key: 'qty', align: 'center', width: '8%' },
        { header: 'السعر', key: 'price', align: 'center', width: '10%' },
        { header: 'الناتج', key: 'total', align: 'center', width: '14%' },
      ],
      rows: invoiceOps.map(op => ({
        date: formatDateDMY(op.date),
        cart: op.cartVehicle || '-',
        customer: op.customerName,
        desc: op.description,
        notes: op.notes || '-',
        qty: formatNumber(op.quantity),
        price: formatNumber(op.price),
        total: formatNumber(op.total),
      })),
      invoiceTotals: {
        invoiceTotal,
        previousBalance,
        paidAmount,
        remainingBalance,
      },
      footerNote: settings?.a5PrintFooter,
      signatures: ['توقيع المستلم', 'إدارة الحسابات'],
    };

    setActivePrintDoc(doc);
  };

  return (
    <div className="space-y-6 page-enter">
      {/* Page Header */}
      <PageHeader
        title={ar.operations.title}
        subtitle={`تاريخ اليومية: ${formatDateDMY(selectedDate)}`}
        icon={ShoppingBag}
        tone="blue"
        actions={
          <>
            <div className="flex items-center gap-2 surface-input rounded-xl px-3 h-10">
              <Calendar className="w-4 h-4 text-[#2596C4] shrink-0" />
              <input
                id="operations-sheet-date"
                type="date"
                aria-label={ar.operations.todayDate}
                value={selectedDate}
                onChange={e => {
                  setSelectedDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs sm:text-sm font-semibold text-[#162033] num-tabular cursor-pointer"
              />
            </div>

            <Button
              variant="secondary"
              size="md"
              icon={FileSpreadsheet}
              loading={isExportingExcel}
              onClick={handleExportExcel}
            >
              تصدير Excel
            </Button>

            <Button
              variant="purple"
              size="md"
              icon={Printer}
              onClick={() => handleOpenInvoicePreview(selectedCustomerFilter !== 'all' ? selectedCustomerFilter : undefined)}
            >
              فاتورة A5
            </Button>

            {onSaveOperationsBatch && (
              <Button
                variant="secondary"
                size="md"
                icon={ClipboardPaste}
                disabled={isDayClosed && currentUser?.role !== 'admin'}
                onClick={() => setIsBulkModalOpen(true)}
              >
                لصق جماعي
              </Button>
            )}

            <Button
              variant="primary"
              size="md"
              icon={Plus}
              disabled={isDayClosed && currentUser?.role !== 'admin'}
              onClick={handleOpenAdd}
            >
              {ar.operations.addRow}
            </Button>
          </>
        }
      />

      {isDayClosed && (
        <div className="bg-[#FDF5E6] text-[#784D0C] rounded-2xl p-4 text-xs sm:text-sm font-semibold flex items-center gap-3">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{ar.operations.lockedWarning}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard label={ar.operations.totalQuantity} value={formatNumber(summary.totalQty)} icon={Layers} tone="neutral" />
        <SummaryCard label={ar.operations.totalAmount} value={formatCurrency(summary.totalAmount, currency)} icon={ShoppingBag} tone="blue" />
        <SummaryCard label={ar.operations.cashTotal} value={formatCurrency(summary.totalCash, currency)} icon={Banknote} tone="green" />
        <SummaryCard label={ar.operations.creditTotal} value={formatCurrency(summary.totalCredit, currency)} icon={CreditCard} tone="red" />
      </div>

      {/* Filters + Spreadsheet Table Card */}
      <div className="surface-card rounded-2xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6E7E96] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={ar.operations.searchPlaceholder}
              value={searchTerm}
              onChange={e => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="surface-input w-full h-10 pr-10 pl-3 rounded-xl text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedVehicle}
              onChange={e => {
                setSelectedVehicle(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="تصفية حسب السيارة"
              className="surface-input h-10 px-3 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <option value="all">{ar.operations.allVehicles}</option>
              {vehicleOptions.map(v => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={selectedCustomerFilter}
              onChange={e => {
                setSelectedCustomerFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="تصفية حسب العميل"
              className="surface-input h-10 px-3 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <option value="all">{ar.operations.allCustomers}</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={selectedTypeFilter}
              onChange={e => {
                setSelectedTypeFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="تصفية حسب النوع"
              className="surface-input h-10 px-3 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <option value="all">الكل (نقدي + آجل)</option>
              <option value="cash">نقدي فقط</option>
              <option value="credit">آجل فقط</option>
            </select>
          </div>
        </div>

        {/* Clean Borderless Table */}
        <div className="overflow-x-auto max-h-[62vh]">
          <table className="w-full text-right text-xs sm:text-sm border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F2EBF7] text-[#4A2766]">
              <tr>
                <th onClick={() => toggleSort('rowNumber')} className="py-3.5 px-3 font-bold text-center w-14 cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  {ar.operations.colRowNumber}
                </th>
                <th onClick={() => toggleSort('cartVehicle')} className="py-3.5 px-3.5 font-bold cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  {ar.operations.colCart}
                </th>
                <th onClick={() => toggleSort('customerName')} className="py-3.5 px-3.5 font-bold cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  <span className="inline-flex items-center gap-1">
                    {ar.operations.colCustomer}
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </span>
                </th>
                <th onClick={() => toggleSort('description')} className="py-3.5 px-3.5 font-bold cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  {ar.operations.colDescription}
                </th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">{ar.operations.colNotes}</th>
                <th onClick={() => toggleSort('quantity')} className="py-3.5 px-3 font-bold text-center cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  {ar.operations.colQuantity}
                </th>
                <th onClick={() => toggleSort('price')} className="py-3.5 px-3 font-bold text-center cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  {ar.operations.colPrice}
                </th>
                <th onClick={() => toggleSort('total')} className="py-3.5 px-3.5 font-bold text-center cursor-pointer whitespace-nowrap hover:bg-[#E7DBF0] transition-colors">
                  {ar.operations.colTotal}
                </th>
                <th className="py-3.5 px-3 font-bold text-center w-28 whitespace-nowrap">إجراءات</th>
              </tr>
            </thead>

            <tbody>
              {paginatedOperations.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    <EmptyState
                      icon={ShoppingBag}
                      title={ar.operations.emptyOperations}
                      description="أضف أول عملية مبيع نقدية أو آجلة لهذا اليوم لتبدأ الحسابات تلقائياً."
                      actionLabel={ar.operations.addRow}
                      actionIcon={Plus}
                      onAction={handleOpenAdd}
                      tone="blue"
                    />
                  </td>
                </tr>
              ) : (
                paginatedOperations.map((op, idx) => {
                  const isCredit = op.type === 'credit';
                  return (
                    <tr
                      key={op.id}
                      className={`transition-colors hover:bg-[#E7F4FA]/60 ${
                        idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'
                      }`}
                    >
                      <td className="py-3 px-3 text-center num-tabular font-bold text-[#8A5A10]">
                        {op.rowNumber}
                      </td>
                      <td className="py-3 px-3.5 text-[#4B5870] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <Truck className="w-3.5 h-3.5 text-[#2596C4]" />
                          {op.cartVehicle}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 font-semibold text-[#162033] whitespace-nowrap">
                        {op.customerName}
                        <span
                          className={`mr-2 text-[11px] font-semibold ${
                            isCredit ? 'text-[#89212C]' : 'text-[#115332]'
                          }`}
                        >
                          · {isCredit ? 'آجل' : 'نقدي'}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-[#162033] max-w-[240px] break-words">
                        {op.description}
                      </td>
                      <td className="py-3 px-3.5 text-[#6E7E96] text-xs max-w-[180px] break-words">
                        {op.notes || '—'}
                      </td>
                      <td className="py-3 px-3 text-center num-tabular font-semibold text-[#162033]">
                        {formatNumber(op.quantity)}
                      </td>
                      <td className="py-3 px-3 text-center num-tabular text-[#4B5870]">
                        {formatNumber(op.price)}
                      </td>
                      <td className="py-3 px-3.5 text-center num-tabular font-bold text-[#0D5473] bg-[#E7F4FA]/40 whitespace-nowrap">
                        {formatCurrency(op.total, currency)}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenInvoicePreview(op.customerId)}
                            title="فاتورة العميل A5"
                            className="w-8 h-8 rounded-lg text-[#7C4BA0] hover:bg-[#F2EBF7] inline-flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(op)}
                            disabled={isDayClosed && currentUser?.role !== 'admin'}
                            title="تعديل"
                            className="w-8 h-8 rounded-lg text-[#2596C4] hover:bg-[#E7F4FA] inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(op.id)}
                            disabled={isDayClosed && currentUser?.role !== 'admin'}
                            title="حذف"
                            className="w-8 h-8 rounded-lg text-[#C43D4B] hover:bg-[#FCEEEF] inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40"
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

            {paginatedOperations.length > 0 && (
              <tfoot>
                <tr className="bg-[#EEF2F8] font-bold text-[#162033]">
                  <td colSpan={5} className="py-3.5 px-4 text-left text-xs sm:text-sm">
                    الإجمالي الكلي لليومية ({operations.length} عملية):
                  </td>
                  <td className="py-3.5 px-3 text-center num-tabular">{formatNumber(summary.totalQty)}</td>
                  <td className="py-3.5 px-3 text-center text-[#6E7E96]">—</td>
                  <td className="py-3.5 px-3.5 text-center num-tabular font-bold text-[#0D5473] bg-[#E7F4FA]">
                    {formatCurrency(summary.totalAmount, currency)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 bg-[#F8FAFD] flex items-center justify-between text-xs text-[#4B5870]">
            <span className="num-tabular">
              {(safeCurrentPage - 1) * pageSize + 1}–{Math.min(safeCurrentPage * pageSize, filteredOperations.length)} من {filteredOperations.length}
            </span>
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="sm" disabled={safeCurrentPage === 1} onClick={() => setCurrentPage(Math.max(safeCurrentPage - 1, 1))}>
                السابق
              </Button>
              <span className="px-2 font-semibold num-tabular">
                {safeCurrentPage} / {totalPages}
              </span>
              <Button variant="secondary" size="sm" disabled={safeCurrentPage === totalPages} onClick={() => setCurrentPage(Math.min(safeCurrentPage + 1, totalPages))}>
                التالي
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Operation Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/45 backdrop-blur-[3px]"
          dir="rtl"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className={`surface-modal rounded-3xl w-full p-5 sm:p-6 text-right max-h-[92vh] overflow-y-auto page-enter transition-all ${
              !editingOperation && addMode === 'bulk' ? 'max-w-4xl' : 'max-w-xl'
            }`}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-[#162033]">
                {editingOperation
                  ? ar.operations.editRow
                  : addMode === 'bulk'
                  ? 'لصق بيانات بشكل جماعي'
                  : ar.operations.addRow}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#4B5870] flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Single Row vs Bulk Paste Switch (when adding new) */}
            {!editingOperation && onSaveOperationsBatch && (
              <div className="grid grid-cols-2 gap-1.5 p-1.5 bg-[#EEF2F8] rounded-2xl mb-5">
                <button
                  type="button"
                  onClick={() => setAddMode('single')}
                  className={`h-9 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    addMode === 'single'
                      ? 'bg-white text-[#0D5473] shadow-[0_2px_6px_rgba(22,32,51,0.06)]'
                      : 'text-[#4B5870]'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                  <span>سطر واحد</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('bulk')}
                  className={`h-9 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    addMode === 'bulk'
                      ? 'bg-white text-[#4A2766] shadow-[0_2px_6px_rgba(22,32,51,0.06)]'
                      : 'text-[#4B5870]'
                  }`}
                >
                  <ClipboardPaste className="w-4 h-4" />
                  <span>لصق جماعي</span>
                </button>
              </div>
            )}

            {!editingOperation && addMode === 'bulk' && onSaveOperationsBatch ? (
              <BulkPasteOperationsPanel
                customers={customers}
                vehicleOptions={vehicleOptions}
                startRowNumber={nextRowNumber}
                selectedDate={selectedDate}
                currency={currency}
                currentUser={currentUser}
                onSaveBatch={onSaveOperationsBatch}
                onCancel={() => setIsModalOpen(false)}
                onSuccessClose={() => setIsModalOpen(false)}
              />
            ) : (
              <>
                {formError && (
                  <div className="mb-4 p-3 rounded-xl bg-[#FCEEEF] text-[#89212C] text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <form onSubmit={handleFormSubmit} className="space-y-4">
              {/* Type Segmented Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#EEF2F8] rounded-2xl">
                <button
                  type="button"
                  onClick={() => setFormType('credit')}
                  className={`h-10 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    formType === 'credit'
                      ? 'bg-[#FCEEEF] text-[#89212C] shadow-[0_2px_6px_rgba(196,61,75,0.12)]'
                      : 'text-[#4B5870]'
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{ar.operations.typeCredit}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormType('cash')}
                  className={`h-10 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    formType === 'cash'
                      ? 'bg-[#E8F6EE] text-[#115332] shadow-[0_2px_6px_rgba(22,131,77,0.12)]'
                      : 'text-[#4B5870]'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  <span>{ar.operations.typeCash}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">رقم السطر (م)</label>
                  <input
                    type="number"
                    min="1"
                    value={formRowNumber}
                    onChange={e => setFormRowNumber(Number(e.target.value))}
                    className="surface-input w-full h-10 px-3 rounded-xl text-sm font-semibold num-tabular text-center"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">العربية / السيارة</label>
                  <input
                    type="text"
                    list="vehicles-datalist"
                    value={formVehicle}
                    onChange={e => setFormVehicle(e.target.value)}
                    placeholder="سيارة 1"
                    className="surface-input w-full h-10 px-3 rounded-xl text-sm font-medium"
                  />
                  <datalist id="vehicles-datalist">
                    {vehicleOptions.map(v => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Customer Picker with quick add */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#4B5870]">العميل (الاسم) *</label>
                  <button
                    type="button"
                    onClick={() => setShowQuickCustomerAdd(v => !v)}
                    className="text-xs font-semibold text-[#2596C4] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{showQuickCustomerAdd ? 'إلغاء' : 'عميل جديد سريع'}</span>
                  </button>
                </div>

                {showQuickCustomerAdd ? (
                  <div className="p-3 rounded-2xl bg-[#E7F4FA] space-y-2.5">
                    <input
                      type="text"
                      placeholder="اسم العميل الجديد"
                      value={newCustName}
                      onChange={e => setNewCustName(e.target.value)}
                      className="bg-white w-full h-10 px-3 rounded-xl text-sm"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="رقم الهاتف (اختياري)"
                        value={newCustPhone}
                        onChange={e => setNewCustPhone(e.target.value)}
                        className="bg-white flex-1 h-10 px-3 rounded-xl text-sm num-tabular"
                      />
                      <Button variant="primary" size="md" loading={isQuickAdding} onClick={handleQuickAddCustomer}>
                        إضافة
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {customers.length > 5 && (
                      <input
                        type="text"
                        placeholder="بحث سريع عن عميل..."
                        value={formCustomerSearch}
                        onChange={e => setFormCustomerSearch(e.target.value)}
                        className="surface-input w-full h-9 px-3 rounded-xl text-xs"
                      />
                    )}
                    <select
                      value={formCustomerId}
                      onChange={e => setFormCustomerId(e.target.value)}
                      required
                      className="surface-input w-full h-10 px-3 rounded-xl text-sm font-semibold cursor-pointer"
                    >
                      <option value="">-- اختر العميل --</option>
                      {filteredCustomersForSelect.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.status === 'suspended' ? '(موقوف)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">البيان / الصنف *</label>
                <input
                  type="text"
                  required
                  placeholder="وصف الصنف أو البضاعة"
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  className="surface-input w-full h-10 px-3 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  placeholder="أي تفاصيل إضافية..."
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  className="surface-input w-full h-10 px-3 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">العدد *</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={formQuantity}
                    onChange={e => setFormQuantity(e.target.value)}
                    className="surface-input w-full h-11 px-3 rounded-xl text-sm font-bold num-tabular text-center"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">السعر *</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="0.00"
                    value={formPrice}
                    onChange={e => setFormPrice(e.target.value)}
                    className="surface-input w-full h-11 px-3 rounded-xl text-sm font-bold num-tabular text-center"
                  />
                </div>
                <div className="bg-[#E7F4FA] rounded-xl h-11 px-3 flex flex-col items-center justify-center">
                  <span className="text-[10px] text-[#4B5870] font-medium leading-none">الناتج</span>
                  <span className="text-sm font-bold text-[#0D5473] num-tabular mt-0.5 leading-none">
                    {formatCurrency(formCalculatedTotal, currency)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <Button variant="secondary" size="md" onClick={() => setIsModalOpen(false)}>
                  {ar.common.cancel}
                </Button>
                <Button type="submit" variant="primary" size="md" loading={isSaving}>
                  {editingOperation ? ar.common.save : 'حفظ العملية'}
                </Button>
              </div>
            </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Dedicated Bulk Paste Modal */}
      {isBulkModalOpen && onSaveOperationsBatch && (
        <BulkPasteOperationsModal
          customers={customers}
          vehicleOptions={vehicleOptions}
          startRowNumber={nextRowNumber}
          selectedDate={selectedDate}
          currency={currency}
          currentUser={currentUser}
          onSaveBatch={onSaveOperationsBatch}
          onCancel={() => setIsBulkModalOpen(false)}
          onSuccessClose={() => setIsBulkModalOpen(false)}
          onClose={() => setIsBulkModalOpen(false)}
        />
      )}

      {/* Print Preview Modal */}
      {activePrintDoc && (
        <PrintPreviewModal documentData={activePrintDoc} onClose={() => setActivePrintDoc(null)} />
      )}

      {/* Delete Confirm Dialog */}
      {deletingId && (
        <ConfirmDialog
          title="حذف عملية البيع"
          description={`${ar.common.confirmDelete} سيتم تحديث حساب العميل وإجمالي اليومية تلقائياً.`}
          onCancel={() => setDeletingId(null)}
          onConfirm={async () => {
            await onDeleteOperation(deletingId);
            setDeletingId(null);
          }}
        />
      )}
    </div>
  );
};
