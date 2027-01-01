import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Download,
  Upload,
  Settings,
  Building,
  Save,
  CheckCircle2,
  Trash2,
  Database,
  Plus,
  X,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { AppSettings, User, Operation, Customer, Collection, Expense, SupplierInvoice, DailyClosing } from '../types/index.ts';
import { toISODateString } from '../utils/calculations.ts';
import { exportFullWorkbookExcel } from '../utils/excelExport.ts';
import { Button, PageHeader, ConfirmDialog } from './ui/DesignSystem.tsx';
import { useToast } from './Toast.tsx';
import { ar } from '../i18n/ar.ts';

interface BackupSettingsViewProps {
  settings: AppSettings;
  currentUser: User | null;
  operations: Operation[];
  customers: Customer[];
  collections: Collection[];
  expenses: Expense[];
  invoices: SupplierInvoice[];
  closings: DailyClosing[];
  onSaveSettings: (settings: AppSettings) => Promise<void>;
  onExportAllJson: () => Promise<any>;
  onImportAllJson: (data: any) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onUpdateRecoveryEmail?: (email: string) => Promise<void>;
  onLinkGoogleAccount?: () => Promise<void>;
}

export const BackupSettingsView: React.FC<BackupSettingsViewProps> = ({
  settings,
  currentUser,
  operations,
  customers,
  collections,
  expenses,
  invoices,
  onSaveSettings,
  onExportAllJson,
  onImportAllJson,
  onResetDemo,
  onUpdateRecoveryEmail,
  onLinkGoogleAccount,
}) => {
  const { showToast } = useToast();
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [businessSubtitle, setBusinessSubtitle] = useState(settings.businessSubtitle);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [currency, setCurrency] = useState(settings.currency);
  const [a5PrintHeader, setA5PrintHeader] = useState(settings.a5PrintHeader);
  const [a5PrintFooter, setA5PrintFooter] = useState(settings.a5PrintFooter);
  const [expenseCategories, setExpenseCategories] = useState<string[]>(settings.expenseCategories);
  const [newCategory, setNewCategory] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [importError, setImportError] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState(currentUser?.recoveryEmail || '');
  const [isSavingRecovery, setIsSavingRecovery] = useState(false);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);

  useEffect(() => {
    setBusinessName(settings.businessName);
    setBusinessSubtitle(settings.businessSubtitle);
    setPhone(settings.phone);
    setAddress(settings.address);
    setCurrency(settings.currency);
    setA5PrintHeader(settings.a5PrintHeader);
    setA5PrintFooter(settings.a5PrintFooter);
    setExpenseCategories(settings.expenseCategories);
  }, [settings]);

  useEffect(() => {
    setRecoveryEmail(currentUser?.recoveryEmail || '');
  }, [currentUser?.recoveryEmail]);

  const handleExportFullExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportFullWorkbookExcel({
        businessName: settings.businessName,
        currency: settings.currency,
        operations,
        customers,
        collections,
        expenses,
        invoices,
      });
      showToast('تم تصدير جميع البيانات في ملف Excel منسق (RTL).', 'success');
    } catch (err) {
      console.error(err);
      showToast('تعذر تصدير ملف Excel.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const data = await onExportAllJson();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `نسخة_احتياطية_${toISODateString(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      showToast('تم تحميل النسخة الاحتياطية بنجاح.', 'success');
    } catch {
      showToast('تعذر تصدير النسخة الاحتياطية.', 'error');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    const reader = new FileReader();
    reader.onload = async event => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        await onImportAllJson(parsed);
      } catch {
        setImportError('فشل استعادة الملف: تأكد من صحة ملف JSON الصادر من نفس النظام.');
      }
    };
    reader.readAsText(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveSettings({
        businessName: businessName.trim(),
        businessSubtitle: businessSubtitle.trim(),
        phone: phone.trim(),
        address: address.trim(),
        currency: currency.trim() || 'ج.م',
        a5PrintHeader: a5PrintHeader.trim(),
        a5PrintFooter: a5PrintFooter.trim(),
        expenseCategories,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch {
      showToast('تعذر حفظ الإعدادات حالياً.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddCategory = () => {
    const clean = newCategory.trim();
    if (!clean) return;
    if (!expenseCategories.includes(clean)) setExpenseCategories([...expenseCategories, clean]);
    setNewCategory('');
  };

  return (
    <div className="space-y-6 page-enter">
      <PageHeader
        title="الإعدادات والنسخ الاحتياطي"
        subtitle="تصدير Excel منسق، إدارة النسخ الاحتياطية، وتخصيص بيانات المنشأة"
        icon={Settings}
        tone="blue"
      />

      {/* Export / Backup Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E8F6EE] text-[#16834D] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#162033]">تصدير Excel شامل (RTL)</h3>
              <p className="text-xs text-[#6E7E96] mt-0.5">
                جداول منسقة بألوان هادئة، معادلات جمع، ومهيأة لطباعة A5.
              </p>
            </div>
          </div>
          <Button
            variant="success"
            size="md"
            icon={Download}
            loading={isExportingExcel}
            onClick={handleExportFullExcel}
            className="w-full"
          >
            تحميل ملف Excel المنسق
          </Button>
        </div>

        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E7F4FA] text-[#2596C4] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#162033]">النسخ الاحتياطي (JSON)</h3>
              <p className="text-xs text-[#6E7E96] mt-0.5">
                حفظ نسخة أمان كاملة من جميع السجلات أو استعادتها لاحقاً.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" size="md" icon={Download} onClick={handleExportJson}>
              تصدير نسخة
            </Button>
            <label className="h-10 px-4 rounded-xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#162033] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors select-none">
              <Upload className="w-4 h-4 shrink-0" />
              <span>استعادة</span>
              <input type="file" accept=".json" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
          {importError && <p className="text-xs text-[#89212C] font-semibold">{importError}</p>}
        </div>
      </div>

      {/* Google Password Recovery Card */}
      {currentUser?.role === 'admin' && (onUpdateRecoveryEmail || onLinkGoogleAccount) && (
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#F2EBF7] text-[#7C4BA0] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#162033]">
                  استعادة كلمة مرور المدير عبر Google
                </h3>
                <p className="text-xs text-[#6E7E96] mt-0.5">
                  عند نسيان كلمة المرور، يمكنك استعادتها فوراً باستخدام حساب Google المرتبط هنا.
                </p>
              </div>
            </div>
            {onLinkGoogleAccount && (
              <Button
                variant="purple"
                size="sm"
                icon={Mail}
                loading={isLinkingGoogle}
                onClick={async () => {
                  setIsLinkingGoogle(true);
                  try {
                    await onLinkGoogleAccount();
                  } finally {
                    setIsLinkingGoogle(false);
                  }
                }}
              >
                ربط بحساب Google الآن
              </Button>
            )}
          </div>

          {onUpdateRecoveryEmail && (
            <form
              onSubmit={async e => {
                e.preventDefault();
                setIsSavingRecovery(true);
                try {
                  await onUpdateRecoveryEmail(recoveryEmail.trim());
                } finally {
                  setIsSavingRecovery(false);
                }
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="email"
                value={recoveryEmail}
                onChange={e => setRecoveryEmail(e.target.value)}
                placeholder="example@gmail.com"
                dir="ltr"
                className="surface-input flex-1 h-10 px-3 rounded-xl text-sm text-left font-semibold"
              />
              <Button type="submit" variant="secondary" size="md" icon={Save} loading={isSavingRecovery}>
                حفظ بريد الاستعادة
              </Button>
            </form>
          )}
        </div>
      )}

      {/* Business Settings Form */}
      <div className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F2EBF7] text-[#7C4BA0] flex items-center justify-center">
              <Building className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[#162033] text-base">{ar.settings.businessInfo}</h3>
          </div>
          {saveSuccess && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#115332]">
              <CheckCircle2 className="w-4 h-4" />
              {ar.common.savedSuccessfully}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.businessName} *</label>
              <input type="text" value={businessName} onChange={e => setBusinessName(e.target.value)} required className="surface-input w-full h-10 px-3 rounded-xl text-sm font-semibold" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.businessSubtitle}</label>
              <input type="text" value={businessSubtitle} onChange={e => setBusinessSubtitle(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.phone}</label>
              <input type="text" value={phone} onChange={e => setPhone(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm num-tabular" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.address}</label>
              <input type="text" value={address} onChange={e => setAddress(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.currency}</label>
              <input type="text" value={currency} onChange={e => setCurrency(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm font-bold" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.a5PrintHeader}</label>
            <input type="text" value={a5PrintHeader} onChange={e => setA5PrintHeader(e.target.value)} className="surface-input w-full h-10 px-3 rounded-xl text-sm" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B5870] mb-1.5">{ar.settings.a5PrintFooter}</label>
            <textarea rows={2} value={a5PrintFooter} onChange={e => setA5PrintFooter(e.target.value)} className="surface-input w-full p-3 rounded-xl text-sm resize-none" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B5870] mb-2">{ar.settings.expenseCategories}</label>
            <div className="flex flex-wrap gap-2 mb-3">
              {expenseCategories.map(cat => (
                <span key={cat} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F2EBF7] text-[#4A2766] rounded-xl text-xs font-semibold">
                  <span>{cat}</span>
                  {expenseCategories.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setExpenseCategories(expenseCategories.filter(c => c !== cat))}
                      className="opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={`حذف ${cat}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex gap-2 max-w-sm">
              <input
                type="text"
                placeholder="بند مصروف جديد..."
                value={newCategory}
                onChange={e => setNewCategory(e.target.value)}
                className="surface-input flex-1 h-10 px-3 rounded-xl text-xs sm:text-sm"
              />
              <Button variant="secondary" size="md" icon={Plus} onClick={handleAddCategory}>
                إضافة
              </Button>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" variant="purple" size="md" icon={Save} loading={isSaving}>
              {ar.settings.saveSettings}
            </Button>
          </div>
        </form>
      </div>

      {/* Fresh Start Zone */}
      <div className="bg-[#FCEEEF] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-bold text-[#89212C]">تصفير وتفريغ كافة البيانات</h4>
          <p className="text-xs text-[#89212C]/80 mt-1">
            مسح جميع السجلات والبدء من جديد بإعداد المنشأة لأول مرة.
          </p>
        </div>
        <Button variant="danger" size="md" icon={Trash2} onClick={() => setConfirmResetOpen(true)}>
          مسح كافة البيانات
        </Button>
      </div>

      {confirmResetOpen && (
        <ConfirmDialog
          title="تأكيد مسح كافة البيانات"
          description="تحذير: سيتم حذف جميع المبيعات، العملاء، المصاريف، والتحصيلات بالكامل والعودة إلى شاشة الإعداد الأولي."
          confirmLabel="نعم، مسح البيانات"
          onCancel={() => setConfirmResetOpen(false)}
          onConfirm={async () => {
            await onResetDemo();
            setConfirmResetOpen(false);
          }}
        />
      )}
    </div>
  );
};
