import React, { useState, useMemo } from 'react';
import {
  Coins,
  Plus,
  Printer,
  Calendar,
  Search,
  Trash2,
  Edit2,
  X,
  Receipt,
  AlertCircle,
} from 'lucide-react';
import { Collection, Customer, User as AuthUser } from '../types/index.ts';
import { formatDateDMY, formatCurrency } from '../utils/calculations.ts';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { PrintDocumentData } from '../utils/printEngine.ts';
import { Button, SummaryCard, EmptyState, ConfirmDialog, PageHeader } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

interface CollectionsViewProps {
  collections: Collection[];
  customers: Customer[];
  currentUser: AuthUser | null;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  currency: string;
  businessName: string;
  onSaveCollection: (collection: Collection) => Promise<void>;
  onDeleteCollection: (id: string) => Promise<void>;
}

export const CollectionsView: React.FC<CollectionsViewProps> = ({
  collections,
  customers,
  currentUser,
  selectedDate,
  setSelectedDate,
  currency,
  businessName,
  onSaveCollection,
  onDeleteCollection,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<Collection | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formCustomerId, setFormCustomerId] = useState('');
  const [formAmount, setFormAmount] = useState<number | string>('');
  const [formNotes, setFormNotes] = useState('');
  const [formReceiptNumber, setFormReceiptNumber] = useState('');
  const [formDate, setFormDate] = useState(selectedDate);
  const [formError, setFormError] = useState('');

  const [activePrintDocument, setActivePrintDocument] = useState<PrintDocumentData | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredCollections = useMemo(() => {
    return collections.filter(c => {
      if (selectedDate && c.date !== selectedDate) return false;
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        if (
          !c.customerName.toLowerCase().includes(s) &&
          !(c.notes || '').toLowerCase().includes(s) &&
          !(c.receiptNumber || '').toLowerCase().includes(s)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [collections, selectedDate, searchTerm]);

  const totalCollectedToday = useMemo(
    () => filteredCollections.reduce((sum, c) => sum + (Number(c.amount) || 0), 0),
    [filteredCollections]
  );

  const handleOpenAdd = () => {
    setEditingCollection(null);
    const firstActive = customers.find(c => c.status !== 'suspended');
    setFormCustomerId(firstActive?.id || customers[0]?.id || '');
    setFormAmount('');
    setFormNotes('');
    setFormReceiptNumber(`سند-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormDate(selectedDate);
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (col: Collection) => {
    setEditingCollection(col);
    setFormCustomerId(col.customerId);
    setFormAmount(col.amount);
    setFormNotes(col.notes || '');
    setFormReceiptNumber(col.receiptNumber || '');
    setFormDate(col.date);
    setFormError('');
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formCustomerId) {
      setFormError('يرجى اختيار العميل.');
      return;
    }
    const customer = customers.find(c => c.id === formCustomerId);
    if (!customer) {
      setFormError('العميل غير موجود.');
      return;
    }
    const amt = Number(formAmount) || 0;
    if (amt <= 0) {
      setFormError('المبلغ المحصل يجب أن يكون أكبر من الصفر.');
      return;
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const collectionToSave: Collection = {
      id: editingCollection ? editingCollection.id : 'col_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      customerId: customer.id,
      customerName: customer.name,
      amount: amt,
      notes: formNotes.trim(),
      receiptNumber: formReceiptNumber.trim() || undefined,
      date: formDate,
      time: editingCollection ? editingCollection.time : timeStr,
      createdAt: editingCollection ? editingCollection.createdAt : now.toISOString(),
      createdByUserId: currentUser?.id || 'usr_admin',
      createdByUserName: currentUser?.name || 'المشرف',
    };

    setIsSaving(true);
    try {
      await onSaveCollection(collectionToSave);
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'حدث خطأ أثناء حفظ سند التحصيل.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenReceiptPrint = (col: Collection) => {
    setActivePrintDocument({
      type: 'receipt',
      title: 'سند قبض نقدية',
      invoiceNumber: col.receiptNumber || col.id,
      date: formatDateDMY(col.date),
      businessName,
      currency,
      customerName: col.customerName,
      columns: [
        { header: 'البيان والتفاصيل', key: 'desc', align: 'right' },
        { header: 'المبلغ المحصل', key: 'amount', align: 'center', width: '130px' },
      ],
      rows: [
        {
          desc: col.notes || 'سداد دفعة نقدية على الحساب الجاري للعميل',
          amount: formatCurrency(col.amount, currency),
        },
      ],
      summaryBoxes: [
        { label: 'إجمالي المبلغ المقبوض', value: formatCurrency(col.amount, currency), color: 'green' },
      ],
      footerNote: 'تم استلام المبلغ أعلاه نقداً وقيده في حساب العميل. يعتبر هذا السند إيصالاً رسمياً بالاستلام.',
      signatures: ['توقيع المستلم', 'توقيع العميل'],
    });
  };

  return (
    <div className="space-y-6 page-enter">
      <PageHeader
        title={ar.collections.title}
        subtitle={ar.collections.subtitle}
        icon={Coins}
        tone="green"
        actions={
          <>
            <div className="flex items-center gap-2 surface-input rounded-xl px-3 h-10">
              <Calendar className="w-4 h-4 text-[#16834D] shrink-0" />
              <input
                type="date"
                aria-label={ar.collections.date}
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-[#162033] num-tabular cursor-pointer"
              />
            </div>
            <Button variant="success" size="md" icon={Plus} onClick={handleOpenAdd}>
              {ar.collections.addCollection}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SummaryCard
          label={`${ar.collections.totalCollectionsToday} · ${formatDateDMY(selectedDate)}`}
          value={formatCurrency(totalCollectedToday, currency)}
          icon={Coins}
          tone="green"
        />
        <SummaryCard
          label="عدد سندات القبض اليوم"
          value={`${filteredCollections.length}`}
          icon={Receipt}
          tone="neutral"
        />
      </div>

      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#6E7E96] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث باسم العميل أو رقم السند أو الملاحظات..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="surface-input w-full h-10 pr-10 pl-3 rounded-xl text-xs sm:text-sm"
            />
          </div>
          <span className="text-xs font-medium text-[#6E7E96] num-tabular">
            {filteredCollections.length} سند
          </span>
        </div>

        <div className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-right text-xs sm:text-sm border-collapse">
            <thead className="sticky top-0 z-10 bg-[#E8F6EE] text-[#115332]">
              <tr>
                <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.collections.receiptNumber}</th>
                <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.collections.customer}</th>
                <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">{ar.collections.amount}</th>
                <th className="py-3.5 px-4 font-bold text-center whitespace-nowrap">{ar.collections.date}</th>
                <th className="py-3.5 px-4 font-bold whitespace-nowrap">{ar.collections.notes}</th>
                <th className="py-3.5 px-3 font-bold text-center w-28 whitespace-nowrap">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredCollections.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={Coins}
                      title={ar.collections.emptyCollections}
                      description="سجّل الدفعات النقدية المستلمة من العملاء ليتم خصمها من أرصدتهم وإضافتها للدرج فوراً."
                      actionLabel={ar.collections.addCollection}
                      actionIcon={Plus}
                      onAction={handleOpenAdd}
                      tone="green"
                    />
                  </td>
                </tr>
              ) : (
                filteredCollections.map((col, idx) => (
                  <tr
                    key={col.id}
                    className={`transition-colors hover:bg-[#E8F6EE]/50 ${
                      idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'
                    }`}
                  >
                    <td className="py-3 px-4 font-semibold text-[#115332] num-tabular whitespace-nowrap">
                      {col.receiptNumber || '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#162033] whitespace-nowrap">
                      {col.customerName}
                    </td>
                    <td className="py-3 px-4 text-center num-tabular font-bold text-[#115332] bg-[#E8F6EE]/40 whitespace-nowrap">
                      {formatCurrency(col.amount, currency)}
                    </td>
                    <td className="py-3 px-4 text-center num-tabular text-[#4B5870] whitespace-nowrap">
                      {formatDateDMY(col.date)}
                      {col.time && <span className="text-[#6E7E96] text-xs mr-1.5">{col.time}</span>}
                    </td>
                    <td className="py-3 px-4 text-[#6E7E96] text-xs max-w-[220px] break-words">
                      {col.notes || '—'}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenReceiptPrint(col)}
                          title="طباعة سند القبض"
                          className="w-8 h-8 rounded-lg text-[#16834D] hover:bg-[#E8F6EE] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(col)}
                          title="تعديل"
                          className="w-8 h-8 rounded-lg text-[#2596C4] hover:bg-[#E7F4FA] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingId(col.id)}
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

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/45 backdrop-blur-[3px]"
          dir="rtl"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="surface-modal rounded-3xl max-w-md w-full p-6 text-right page-enter"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-[#162033]">
                {editingCollection ? 'تعديل سند تحصيل' : ar.collections.addCollection}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-[#EEF2F8] text-[#4B5870] flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-[#FCEEEF] text-[#89212C] text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">
                  {ar.collections.customer} *
                </label>
                <select
                  value={formCustomerId}
                  onChange={e => setFormCustomerId(e.target.value)}
                  required
                  className="surface-input w-full h-10 px-3 rounded-xl text-sm font-semibold cursor-pointer"
                >
                  <option value="" disabled>-- اختر العميل --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.status === 'suspended' ? '(موقوف)' : `(الرصيد: ${c.currentBalance} ${currency})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">
                    {ar.collections.amount} ({currency}) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    placeholder="0.00"
                    value={formAmount}
                    onChange={e => setFormAmount(e.target.value)}
                    required
                    className="surface-input w-full h-10 px-3 rounded-xl text-sm font-bold num-tabular text-[#115332]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">
                    {ar.collections.receiptNumber}
                  </label>
                  <input
                    type="text"
                    value={formReceiptNumber}
                    onChange={e => setFormReceiptNumber(e.target.value)}
                    className="surface-input w-full h-10 px-3 rounded-xl text-sm num-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">
                  {ar.collections.date}
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={e => setFormDate(e.target.value)}
                  required
                  className="surface-input w-full h-10 px-3 rounded-xl text-sm num-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">
                  {ar.collections.notes}
                </label>
                <input
                  type="text"
                  placeholder="دفعة نقدية، تحويل بنكي..."
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  className="surface-input w-full h-10 px-3 rounded-xl text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <Button variant="secondary" size="md" onClick={() => setIsModalOpen(false)}>
                  {ar.common.cancel}
                </Button>
                <Button type="submit" variant="success" size="md" loading={isSaving}>
                  {editingCollection ? ar.common.save : 'حفظ التحصيل'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activePrintDocument && (
        <PrintPreviewModal documentData={activePrintDocument} onClose={() => setActivePrintDocument(null)} />
      )}

      {deletingId && (
        <ConfirmDialog
          title="حذف سند التحصيل"
          description={`${ar.common.confirmDelete} سيتم استرجاع مديونية العميل وخصم المبلغ من النقدية بالدرج.`}
          onCancel={() => setDeletingId(null)}
          onConfirm={async () => {
            await onDeleteCollection(deletingId);
            setDeletingId(null);
          }}
        />
      )}
    </div>
  );
};
