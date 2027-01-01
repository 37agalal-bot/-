import React, { useState, useMemo } from 'react';
import {
  Users,
  Upload,
  FileSpreadsheet,
  ClipboardPaste,
  Grid,
  Download,
  AlertCircle,
  CheckCircle2,
  X,
  Plus,
  Trash2,
  KeyRound,
  Printer,
  Check,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Customer, User } from '../types/index.ts';
import { generateUsername, generateStrongPassword, generateSalt, hashPassword } from '../utils/crypto.ts';
import { printViaIsolatedIframe, PrintDocumentData } from '../utils/printEngine.ts';
import { Button, EmptyState } from './ui/DesignSystem.tsx';

interface ParsedCustomerRow {
  id: string;
  name: string;
  phone: string;
  address: string;
  initialBalance: number;
  username: string;
  password: string;
  status: 'valid' | 'missing_name' | 'duplicate_name' | 'duplicate_username';
  errorMsg?: string;
}

interface BulkAddCustomersModalProps {
  existingCustomers: Customer[];
  existingUsers: User[];
  businessName: string;
  currency: string;
  onImportBatch: (
    customers: Customer[],
    users: User[]
  ) => Promise<{ added: number; skipped: number }>;
  onClose: () => void;
}

export const BulkAddCustomersModal: React.FC<BulkAddCustomersModalProps> = ({
  existingCustomers,
  existingUsers,
  businessName,
  currency,
  onImportBatch,
  onClose,
}) => {
  const [activeMethod, setActiveMethod] = useState<'excel' | 'paste' | 'grid'>('excel');
  const [rawPastedText, setRawPastedText] = useState('');
  const [rows, setRows] = useState<ParsedCustomerRow[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [importError, setImportError] = useState('');

  const [importSummary, setImportSummary] = useState<{
    added: number;
    skipped: number;
    credentialsList: Array<{ name: string; username: string; password: string }>;
  } | null>(null);

  const existingNamesSet = useMemo(
    () => new Set(existingCustomers.map(c => c.name.trim().toLowerCase())),
    [existingCustomers]
  );
  const existingUsernamesSet = useMemo(
    () => new Set(existingUsers.map(u => u.username.trim().toLowerCase())),
    [existingUsers]
  );

  const validateRow = (
    row: { name: string; username?: string; phone?: string },
    currentNamesInBatch: Set<string>,
    currentUsernamesInBatch: Set<string>
  ): { status: ParsedCustomerRow['status']; errorMsg?: string } => {
    const cleanName = (row.name || '').trim().toLowerCase();
    if (!cleanName) {
      return { status: 'missing_name', errorMsg: 'الاسم مطلوب' };
    }
    if (existingNamesSet.has(cleanName) || currentNamesInBatch.has(cleanName)) {
      return { status: 'duplicate_name', errorMsg: 'الاسم مكرر' };
    }
    const cleanUser = (row.username || '').trim().toLowerCase();
    if (cleanUser && (existingUsernamesSet.has(cleanUser) || currentUsernamesInBatch.has(cleanUser))) {
      return { status: 'duplicate_username', errorMsg: 'اسم المستخدم مكرر' };
    }
    return { status: 'valid' };
  };

  const revalidateAllRows = (list: ParsedCustomerRow[]): ParsedCustomerRow[] => {
    const batchNames = new Set<string>();
    const batchUsers = new Set<string>();

    return list.map(r => {
      const v = validateRow(r, batchNames, batchUsers);
      const cleanName = r.name.trim().toLowerCase();
      const cleanUser = r.username.trim().toLowerCase();
      if (cleanName) batchNames.add(cleanName);
      if (cleanUser) batchUsers.add(cleanUser);
      return { ...r, status: v.status, errorMsg: v.errorMsg };
    });
  };

  const handleDownloadTemplate = () => {
    const headers = [
      ['الاسم (مطلوب)', 'رقم الهاتف', 'العنوان', 'الرصيد الافتتاحي', 'اسم المستخدم (اختياري)', 'كلمة المرور (اختياري)'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(headers);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'نموذج_إضافة_عملاء');
    XLSX.writeFile(wb, 'نموذج_استيراد_العملاء.xlsx');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');

    const reader = new FileReader();
    reader.onload = evt => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const sheetName = wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        const rawJson: any[] = XLSX.utils.sheet_to_json(ws, { header: 1 });

        if (rawJson.length <= 1) {
          setImportError('الملف لا يحتوي على بيانات عملاء بعد صف العناوين.');
          return;
        }

        const dataRows = rawJson.slice(1);
        const parsed: ParsedCustomerRow[] = [];

        dataRows.forEach((r, idx) => {
          if (!r || r.length === 0 || !r[0]) return;
          parsed.push({
            id: 'row_' + idx + '_' + Date.now(),
            name: String(r[0] || '').trim(),
            phone: String(r[1] || '').trim(),
            address: String(r[2] || '').trim(),
            initialBalance: Number(r[3]) || 0,
            username: String(r[4] || '').trim(),
            password: String(r[5] || '').trim(),
            status: 'valid',
          });
        });

        setRows(revalidateAllRows(parsed));
      } catch (err) {
        console.error('Failed reading excel:', err);
        setImportError('تعذر قراءة الملف. تأكد من أنه ملف Excel (.xlsx) أو CSV صالح.');
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleParseClipboardText = () => {
    if (!rawPastedText.trim()) return;

    const lines = rawPastedText.split(/\r?\n/).filter(l => l.trim().length > 0);
    const parsed: ParsedCustomerRow[] = [];

    lines.forEach((line, idx) => {
      const delimiter = line.includes('\t') ? '\t' : ',';
      const parts = line.split(delimiter).map(p => p.trim());

      parsed.push({
        id: 'clip_' + idx + '_' + Date.now(),
        name: parts[0] || '',
        phone: parts[1] || '',
        address: parts[2] || '',
        initialBalance: Number(parts[3]) || 0,
        username: parts[4] || '',
        password: parts[5] || '',
        status: 'valid',
      });
    });

    setRows(revalidateAllRows(parsed));
  };

  const handleAddMoreRowsToGrid = (count = 10) => {
    const newEmptyRows: ParsedCustomerRow[] = Array.from({ length: count }, (_, i) => ({
      id: 'grid_' + Date.now() + '_' + i,
      name: '',
      phone: '',
      address: '',
      initialBalance: 0,
      username: '',
      password: '',
      status: 'missing_name',
    }));
    setRows(prev => [...prev, ...newEmptyRows]);
  };

  const handleUpdateRowCell = (id: string, field: keyof ParsedCustomerRow, value: any) => {
    setRows(prev => {
      const updated = prev.map(r => (r.id === id ? { ...r, [field]: value } : r));
      return revalidateAllRows(updated);
    });
  };

  const handleDeleteRow = (id: string) => {
    setRows(prev => revalidateAllRows(prev.filter(r => r.id !== id)));
  };

  const handleAutoGenerateCredentials = () => {
    const existingList = [
      ...Array.from(existingUsernamesSet),
      ...rows.map(r => r.username).filter(Boolean),
    ];

    setRows(prev => {
      const updated = prev.map(r => {
        if (!r.name.trim()) return r;
        const u = r.username.trim() || generateUsername(r.name, existingList);
        const p = r.password.trim() || generateStrongPassword(8);
        return { ...r, username: u, password: p };
      });
      return revalidateAllRows(updated);
    });
  };

  const handleConfirmImport = async () => {
    const validRows = rows.filter(r => r.status === 'valid' && r.name.trim());
    if (validRows.length === 0) return;

    setImportError('');
    setIsProcessing(true);
    setProgressPct(5);

    try {
      const customersToAdd: Customer[] = [];
      const usersToAdd: User[] = [];
      const credentialsList: Array<{ name: string; username: string; password: string }> = [];
      const existingUsernames = new Set(existingUsers.map(u => u.username.toLowerCase()));

      const total = validRows.length;
      for (let i = 0; i < total; i++) {
        const row = validRows[i];
        const customerId = 'cust_' + Date.now() + '_' + i;

        const finalUser = (
          row.username.trim() || generateUsername(row.name, Array.from(existingUsernames))
        ).toLowerCase();
        existingUsernames.add(finalUser);

        const finalPass = row.password.trim() || generateStrongPassword(8);
        const salt = generateSalt();
        const hash = await hashPassword(finalPass, salt);

        const customer: Customer = {
          id: customerId,
          name: row.name.trim(),
          phone: row.phone.trim(),
          address: row.address.trim(),
          initialBalance: row.initialBalance || 0,
          currentBalance: row.initialBalance || 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          hasLoginAccount: true,
          username: finalUser,
          passwordHash: hash,
          salt,
          status: 'active',
          plainPasswordPreview: finalPass,
        };

        const user: User = {
          id: 'usr_c_' + customerId,
          username: finalUser,
          passwordHash: hash,
          salt,
          role: 'customer',
          customerId,
          name: customer.name,
          createdAt: new Date().toISOString(),
          status: 'active',
          mustChangePassword: false,
        };

        customersToAdd.push(customer);
        usersToAdd.push(user);
        credentialsList.push({
          name: customer.name,
          username: finalUser,
          password: finalPass,
        });

        if (i % 10 === 0 || i === total - 1) {
          setProgressPct(Math.round(((i + 1) / total) * 95));
        }
      }

      const res = await onImportBatch(customersToAdd, usersToAdd);
      setProgressPct(100);
      setImportSummary({
        added: res.added,
        skipped: res.skipped,
        credentialsList,
      });
    } catch (err: any) {
      setImportError(err?.message || 'حدث خطأ أثناء حفظ قائمة العملاء في قاعدة البيانات.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportCredentialsExcel = () => {
    if (!importSummary) return;
    const rowsExcel = [
      ['كشف بيانات تسجيل دخول العملاء للطباعة والتوزيع'],
      ['المنشأة:', businessName],
      ['تاريخ الاستيراد:', new Date().toLocaleDateString('ar-EG')],
      [],
      ['م', 'اسم العميل', 'اسم المستخدم للدخول', 'كلمة المرور', 'ملاحظات'],
    ];

    importSummary.credentialsList.forEach((c, idx) => {
      rowsExcel.push([
        (idx + 1).toString(),
        c.name,
        c.username,
        c.password,
        'يرجى الاحتفاظ ببيانات الدخول في سرية تامة',
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rowsExcel);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'بيانات_دخول_العملاء');
    XLSX.writeFile(wb, `بيانات_دخول_العملاء_${Date.now()}.xlsx`);
  };

  const handlePrintCredentialsA5 = () => {
    if (!importSummary) return;
    const docData: PrintDocumentData = {
      type: 'statement',
      title: 'كشف بيانات دخول العملاء الجدد',
      businessName,
      currency,
      date: new Date().toLocaleDateString('ar-EG'),
      tableHeaders: ['م', 'اسم العميل', 'اسم المستخدم', 'كلمة المرور'],
      tableRows: importSummary.credentialsList.map((c, idx) => [
        idx + 1,
        c.name,
        c.username,
        c.password,
      ]),
      footerNote: 'تم إنشاء هذه الحسابات وتوليد كلمات المرور تلقائياً بواسطة المنظومة المحاسبية.',
    };
    void printViaIsolatedIframe(docData, 'A5').catch(err => {
      console.error('Credentials print failed:', err);
    });
  };

  const validCount = rows.filter(r => r.status === 'valid').length;
  const errorCount = rows.length - validCount;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#162033]/40 backdrop-blur-[2px]"
      dir="rtl"
    >
      <div className="surface-modal max-w-5xl w-full flex flex-col max-h-[92vh] overflow-hidden text-right">
        {/* Header */}
        <div className="p-5 flex items-center justify-between bg-[#F2EBF7]/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#7C4BA0] text-white flex items-center justify-center shadow-[0_4px_12px_rgba(124,75,160,0.28)]">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#162033]">
                إضافة عملاء بشكل جماعي
              </h2>
              <p className="text-xs text-[#5B6B84]">
                استيراد من Excel أو لصق سريع أو جدول إدخال مباشر مع توليد بيانات الدخول
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl bg-white/80 text-[#5B6B84] hover:text-[#162033] hover:bg-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {importSummary ? (
          <div className="p-6 sm:p-10 flex-1 overflow-y-auto space-y-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-[#E8F6EE] text-[#16834D] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-2xl font-bold text-[#162033]">تم اكتمال الاستيراد بنجاح</h3>
              <p className="text-sm text-[#5B6B84] mt-1">
                تم إضافة <strong className="text-[#16834D] font-bold num-tabular">{importSummary.added}</strong> عميل جديد،
                وتخطي <strong className="text-[#9A6A00] font-bold num-tabular">{importSummary.skipped}</strong> سجل مكرر.
              </p>
            </div>

            <div className="max-w-md mx-auto p-5 bg-[#E7F4FA] rounded-2xl text-right space-y-3">
              <div className="flex items-center gap-2 text-[#1D7AA3] font-bold text-sm">
                <KeyRound className="w-4 h-4" />
                <span>بيانات دخول العملاء المستوردين</span>
              </div>
              <p className="text-xs text-[#334155] leading-relaxed">
                تم إنشاء حسابات دخول لكل عميل. يمكنك تصديرها الآن أو طباعتها لتسليمها للعملاء:
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button
                  variant="success"
                  size="sm"
                  icon={FileSpreadsheet}
                  onClick={handleExportCredentialsExcel}
                >
                  تصدير Excel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={Printer}
                  onClick={handlePrintCredentialsA5}
                >
                  طباعة A5
                </Button>
              </div>
            </div>

            <Button variant="purple" onClick={onClose}>
              إغلاق والعودة لقائمة العملاء
            </Button>
          </div>
        ) : (
          <>
            {/* Method Tabs */}
            <div className="px-5 py-3 flex flex-wrap gap-2 bg-[#F4F6FB] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveMethod('excel');
                  if (rows.length === 0) setRows([]);
                }}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  activeMethod === 'excel'
                    ? 'bg-white text-[#1D7AA3] shadow-[0_2px_8px_rgba(22,32,51,0.06)]'
                    : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>1. رفع ملف Excel / CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveMethod('paste')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  activeMethod === 'paste'
                    ? 'bg-white text-[#1D7AA3] shadow-[0_2px_8px_rgba(22,32,51,0.06)]'
                    : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>2. لصق من الحافظة</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveMethod('grid');
                  if (rows.length === 0) handleAddMoreRowsToGrid(5);
                }}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  activeMethod === 'grid'
                    ? 'bg-white text-[#1D7AA3] shadow-[0_2px_8px_rgba(22,32,51,0.06)]'
                    : 'text-[#5B6B84] hover:text-[#162033]'
                }`}
              >
                <Grid className="w-4 h-4" />
                <span>3. جدول إدخال سريع</span>
              </button>
            </div>

            {/* Method Content */}
            <div className="p-4 sm:p-5 bg-white shrink-0">
              {importError && (
                <div className="mb-3 p-3 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{importError}</span>
                </div>
              )}
              {activeMethod === 'excel' && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-[#E7F4FA]/70">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#162033]">رفع ملف جاهز (.xlsx أو .csv)</p>
                    <p className="text-[11px] text-[#5B6B84]">
                      نزّل النموذج المنسق ثم عبّئه وارفعه ليتم قراءة العملاء وتدقيقهم فوراً.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Download}
                      onClick={handleDownloadTemplate}
                    >
                      تنزيل النموذج
                    </Button>
                    <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#2596C4] hover:bg-[#1D7AA3] rounded-xl cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      <span>اختيار الملف</span>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              {activeMethod === 'paste' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#5B6B84]">
                    الصق بيانات العملاء المنسوخة من Excel (عميل في كل سطر مفصولاً بـ Tab أو فاصلة):
                  </p>
                  <textarea
                    rows={4}
                    value={rawPastedText}
                    onChange={e => setRawPastedText(e.target.value)}
                    placeholder="الاسم	الهاتف	العنوان	الرصيد الافتتاحي"
                    className="surface-input w-full p-3 text-xs text-[#162033]"
                  />
                  <div className="flex justify-end">
                    <Button variant="primary" size="sm" onClick={handleParseClipboardText}>
                      معالجة وتدقيق القائمة
                    </Button>
                  </div>
                </div>
              )}

              {activeMethod === 'grid' && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#5B6B84] font-semibold">
                    أدخل بيانات العملاء في الجدول أدناه مباشرة باستخدام لوحة المفاتيح:
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Plus}
                    onClick={() => handleAddMoreRowsToGrid(10)}
                  >
                    إضافة 10 أسطر
                  </Button>
                </div>
              )}
            </div>

            {/* Preview Table */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-[#162033]">معاينة وتدقيق العملاء:</span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#E8F6EE] text-[#16834D] font-bold num-tabular">
                    {validCount} سليم
                  </span>
                  {errorCount > 0 && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#FCEEEF] text-[#C43D4B] font-bold num-tabular">
                      {errorCount} يحتاج تعديل
                    </span>
                  )}
                </div>

                {rows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoGenerateCredentials}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2EBF7] text-[#6B3F8D] hover:bg-[#E8DDF1] text-xs font-bold cursor-pointer transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>توليد بيانات الدخول تلقائياً</span>
                  </button>
                )}
              </div>

              {rows.length === 0 ? (
                <div className="rounded-2xl bg-[#F4F6FB]">
                  <EmptyState
                    icon={Users}
                    title="لم يتم تحميل أسطر بعد"
                    description="اختر إحدى الطرق الثلاث أعلاه للبدء في استيراد العملاء."
                    tone="blue"
                  />
                </div>
              ) : (
                <div className="rounded-2xl overflow-x-auto bg-white shadow-[0_2px_12px_rgba(22,32,51,0.05)]">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F2EBF7] text-[#4C2C66] font-bold">
                        <th className="py-3 px-3 text-center w-10">م</th>
                        <th className="py-3 px-3">الاسم *</th>
                        <th className="py-3 px-3">رقم الهاتف</th>
                        <th className="py-3 px-3">العنوان</th>
                        <th className="py-3 px-3 text-center w-28">الرصيد الافتتاحي</th>
                        <th className="py-3 px-3">اسم المستخدم</th>
                        <th className="py-3 px-3">كلمة المرور</th>
                        <th className="py-3 px-3 text-center w-24">الحالة</th>
                        <th className="py-3 px-2 text-center w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, idx) => {
                        const isValid = row.status === 'valid';
                        return (
                          <tr
                            key={row.id}
                            className={`transition-colors ${
                              !isValid
                                ? 'bg-[#FCEEEF]/60'
                                : idx % 2 === 1
                                ? 'bg-[#F8FAFE]'
                                : 'bg-white'
                            }`}
                          >
                            <td className="py-2 px-3 text-center num-tabular text-[#7C8AA0] font-bold">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.name}
                                onChange={e => handleUpdateRowCell(row.id, 'name', e.target.value)}
                                placeholder="اسم العميل *"
                                className="w-full px-2 py-1.5 rounded-lg bg-transparent focus:bg-[#EEF5FC] font-bold text-[#162033]"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="tel"
                                value={row.phone}
                                onChange={e => handleUpdateRowCell(row.id, 'phone', e.target.value)}
                                placeholder="الهاتف"
                                className="w-full px-2 py-1.5 rounded-lg bg-transparent focus:bg-[#EEF5FC] num-tabular text-[#334155]"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.address}
                                onChange={e => handleUpdateRowCell(row.id, 'address', e.target.value)}
                                placeholder="العنوان"
                                className="w-full px-2 py-1.5 rounded-lg bg-transparent focus:bg-[#EEF5FC] text-[#334155]"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="number"
                                step="any"
                                value={row.initialBalance}
                                onChange={e => handleUpdateRowCell(row.id, 'initialBalance', Number(e.target.value))}
                                className="w-full px-1 py-1.5 rounded-lg text-center num-tabular font-bold bg-transparent focus:bg-[#EEF5FC] text-[#162033]"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.username}
                                onChange={e => handleUpdateRowCell(row.id, 'username', e.target.value)}
                                placeholder="تلقائي"
                                className="w-full px-2 py-1.5 rounded-lg bg-transparent focus:bg-[#EEF5FC] num-tabular text-[11px] text-[#334155]"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.password}
                                onChange={e => handleUpdateRowCell(row.id, 'password', e.target.value)}
                                placeholder="تلقائي"
                                className="w-full px-2 py-1.5 rounded-lg bg-transparent focus:bg-[#EEF5FC] num-tabular text-[11px] text-[#334155]"
                              />
                            </td>
                            <td className="py-2 px-2 text-center whitespace-nowrap">
                              {isValid ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16834D] bg-[#E8F6EE] px-2 py-0.5 rounded-lg">
                                  <Check className="w-3 h-3" />
                                  سليم
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C43D4B] bg-[#FCEEEF] px-2 py-0.5 rounded-lg"
                                  title={row.errorMsg}
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  {row.errorMsg}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row.id)}
                                aria-label="حذف السطر"
                                className="text-[#7C8AA0] hover:text-[#C43D4B] p-1 rounded-lg hover:bg-[#FCEEEF] cursor-pointer transition-colors"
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
              )}
            </div>

            {isProcessing && (
              <div className="px-5 py-3 bg-[#E7F4FA] shrink-0">
                <div className="flex items-center justify-between text-xs font-bold text-[#1D7AA3] mb-1.5">
                  <span>جاري معالجة وتشفير حسابات العملاء...</span>
                  <span className="num-tabular">{progressPct}%</span>
                </div>
                <div className="h-2 w-full bg-white rounded-full overflow-hidden">
                  <div
                    style={{ width: `${progressPct}%` }}
                    className="h-full bg-[#2596C4] rounded-full transition-all duration-200"
                  />
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 bg-[#F4F6FB] shrink-0">
              <span className="text-xs text-[#5B6B84] font-semibold">
                سيتم استيراد كافة الأسطر السليمة وتخطي المكرر تلقائياً.
              </span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={onClose}>
                  إلغاء
                </Button>
                <Button
                  variant="purple"
                  size="sm"
                  disabled={validCount === 0 || isProcessing}
                  loading={isProcessing}
                  icon={CheckCircle2}
                  onClick={handleConfirmImport}
                >
                  تأكيد استيراد {validCount} عميل
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
