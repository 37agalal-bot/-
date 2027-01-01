import React, { useState } from 'react';
import {
  Printer,
  Image as ImageIcon,
  Share2,
  Copy,
  X,
  Check,
} from 'lucide-react';
import {
  PrintDocumentData,
  PaperSize,
  printViaIsolatedIframe,
  captureDocumentAsPNG,
  triggerFileDownload,
  normalizeDocData,
} from '../utils/printEngine.ts';
import { Button } from './ui/DesignSystem.tsx';
import { useToast } from './Toast.tsx';

interface PrintPreviewModalProps {
  documentData: PrintDocumentData;
  onClose: () => void;
}

function formatNum(value: number): string {
  return (Number(value) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({ documentData, onClose }) => {
  const { showToast } = useToast();
  const [paperSize, setPaperSize] = useState<PaperSize>('A5');
  const [includeNotes, setIncludeNotes] = useState(documentData.includeNotes ?? true);
  const [isCapturing, setIsCapturing] = useState(false);
  const [copiedSuccess, setCopiedSuccess] = useState(false);

  const activeDoc: PrintDocumentData = {
    ...documentData,
    includeNotes,
    footerNote: includeNotes ? documentData.footerNote : undefined,
  };

  const { headers, columnAligns, rows, summaries } = normalizeDocData(activeDoc);
  const contactParts = [documentData.phone || documentData.businessPhone, documentData.address || documentData.businessAddress].filter(Boolean);
  const currency = documentData.currency || '';
  const isInvoice = documentData.type === 'invoice' || Boolean(documentData.invoiceTotals);

  const handlePrint = async () => {
    try {
      await printViaIsolatedIframe(activeDoc, paperSize);
      showToast('تم فتح نافذة الطباعة بنجاح.', 'success');
    } catch {
      showToast('حدث خطأ أثناء محاولة الطباعة.', 'error');
    }
  };

  const handleSaveImage = async () => {
    setIsCapturing(true);
    try {
      const safeTitle = documentData.title.replace(/\s+/g, '_');
      const safeCustomer = documentData.customerName ? `${documentData.customerName.replace(/\s+/g, '_')}_` : '';
      const fileName = `${safeTitle}_${safeCustomer}${documentData.date}.png`;
      const { blob } = await captureDocumentAsPNG(activeDoc, fileName, paperSize);
      triggerFileDownload(blob, fileName);
      showToast('تم حفظ المستند كصورة PNG عالية الدقة!', 'success');
    } catch (e) {
      console.error(e);
      showToast('حدث خطأ أثناء تصدير الصورة.', 'error');
    } finally {
      setIsCapturing(false);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        setIsCapturing(true);
        const fileName = `${documentData.title.replace(/\s+/g, '_')}_${documentData.date}.png`;
        const { blob } = await captureDocumentAsPNG(activeDoc, fileName, paperSize);
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: documentData.title,
            text: `${documentData.title} - ${documentData.businessName}`,
            files: [file],
          });
          showToast('تمت المشاركة بنجاح!', 'success');
        } else {
          await navigator.share({
            title: documentData.title,
            text: `${documentData.title} - ${documentData.businessName}\nالتاريخ: ${documentData.date}`,
          });
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          showToast('تعذرت المشاركة.', 'error');
        }
      } finally {
        setIsCapturing(false);
      }
    } else {
      showToast('المشاركة المباشرة غير مدعومة في هذا المتصفح.', 'info');
    }
  };

  const handleCopyClipboard = async () => {
    try {
      setIsCapturing(true);
      const { blob } = await captureDocumentAsPNG(activeDoc, 'preview.png', paperSize);
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedSuccess(true);
        setTimeout(() => setCopiedSuccess(false), 3000);
        showToast('تم نسخ صورة المستند إلى الحافظة بنجاح!', 'success');
      } else {
        showToast('نسخ الصور غير مدعوم في هذا المتصفح، يرجى استخدام حفظ كصورة.', 'info');
      }
    } catch {
      showToast('تعذر النسخ إلى الحافظة، يمكنك حفظ الصورة مباشرة.', 'info');
    } finally {
      setIsCapturing(false);
    }
  };

  const getSummaryTone = (color?: string) => {
    switch (color) {
      case 'rose':
      case 'red':
        return 'bg-[#FCEEEF] text-[#89212C]';
      case 'emerald':
      case 'green':
        return 'bg-[#E8F6EE] text-[#115332]';
      case 'sky':
      case 'blue':
        return 'bg-[#E7F4FA] text-[#0D5473]';
      case 'purple':
        return 'bg-[#F2EBF7] text-[#4A2766]';
      default:
        return 'bg-[#EEF2F8] text-[#162033]';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-[#162033]/50 backdrop-blur-[3px]"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="surface-modal rounded-3xl max-w-4xl w-full flex flex-col max-h-[94vh] overflow-hidden text-right page-enter"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFD]">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1E7FA7]">معاينة الطباعة والمستندات</p>
            <h3 className="text-base sm:text-lg font-bold text-[#162033] mt-0.5 truncate">
              {documentData.title} {documentData.customerName ? `— ${documentData.customerName}` : ''}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center bg-[#EEF2F8] rounded-xl p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPaperSize('A5')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  paperSize === 'A5' ? 'bg-[#2596C4] text-white' : 'text-[#4B5870] hover:text-[#162033]'
                }`}
              >
                A5
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  paperSize === 'A4' ? 'bg-[#2596C4] text-white' : 'text-[#4B5870] hover:text-[#162033]'
                }`}
              >
                A4
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#4B5870] flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Actions Toolbar */}
        <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 bg-white">
          <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[#4B5870] select-none">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={e => setIncludeNotes(e.target.checked)}
              className="w-4 h-4 rounded accent-[#2596C4] cursor-pointer"
            />
            <span>تضمين الملاحظات وتذييل الورقة</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" icon={Printer} onClick={handlePrint}>
              طباعة / PDF
            </Button>
            <Button
              variant="purple"
              size="sm"
              icon={ImageIcon}
              loading={isCapturing}
              onClick={handleSaveImage}
            >
              {isCapturing ? 'جاري التصدير...' : 'حفظ كصورة PNG'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Share2}
              disabled={isCapturing}
              onClick={handleShare}
            >
              <span className="hidden sm:inline">مشاركة</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={copiedSuccess ? Check : Copy}
              disabled={isCapturing}
              onClick={handleCopyClipboard}
            >
              <span className="hidden sm:inline">{copiedSuccess ? 'تم النسخ' : 'نسخ'}</span>
            </Button>
          </div>
        </div>

        {/* Live Visual Sheet Preview */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-[#EEF2F8] flex justify-center">
          <div
            className="bg-white rounded-2xl shadow-[0_6px_28px_rgba(22,32,51,0.08)] p-4 sm:p-6 w-full transition-all"
            style={{ maxWidth: paperSize === 'A5' ? '148mm' : '210mm', height: 'fit-content' }}
          >
            {/* Header Block */}
            <div className="bg-[#E7F4FA] rounded-2xl p-4 mb-3">
              <div className="flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-[#0D5473] leading-snug">
                    {documentData.businessName || 'المنشأة التجارية'}
                  </h2>
                  {documentData.businessSubtitle && (
                    <p className="text-xs text-[#4B5870] mt-0.5">{documentData.businessSubtitle}</p>
                  )}
                  {contactParts.length > 0 && (
                    <p className="text-[11px] text-[#6E7E96] mt-1">{contactParts.join(' · ')}</p>
                  )}
                </div>

                <div className="text-left shrink-0">
                  <span className="inline-block px-3 py-1 bg-[#2596C4] text-white rounded-xl font-bold text-xs whitespace-nowrap">
                    {documentData.title}
                  </span>
                  {documentData.invoiceNumber && (
                    <p className="text-xs font-semibold text-[#162033] mt-1.5 num-tabular">
                      رقم: {documentData.invoiceNumber}
                    </p>
                  )}
                  <p className="text-[11px] text-[#4B5870] mt-0.5 num-tabular">
                    التاريخ: {documentData.date}
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Block */}
            {(documentData.customerName || documentData.dateRangeText || documentData.customerPhone) && (
              <div className="mb-3 p-3 bg-[#F4F7FC] rounded-xl flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  {documentData.customerName && (
                    <p className="font-bold text-[#162033]">
                      <span className="text-[#6E7E96] font-medium">العميل: </span>
                      {documentData.customerName}
                    </p>
                  )}
                  {(documentData.customerPhone || documentData.customerAddress || documentData.customerAccountNote) && (
                    <p className="text-[11px] text-[#4B5870] mt-0.5">
                      {[documentData.customerPhone, documentData.customerAddress, documentData.customerAccountNote]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                {documentData.dateRangeText && (
                  <p className="text-[11px] text-[#4B5870] num-tabular">{documentData.dateRangeText}</p>
                )}
              </div>
            )}

            {/* Opening balance (for statements) */}
            {!documentData.invoiceTotals && documentData.openingBalance !== undefined && (
              <div className="mb-3 px-3 py-2 bg-[#F2EBF7] rounded-xl flex justify-between text-xs font-semibold text-[#4A2766]">
                <span>رصيد سابق / افتتاحي قبل الفترة</span>
                <span className="num-tabular font-bold">
                  {formatNum(documentData.openingBalance)} {currency}
                </span>
              </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto rounded-xl">
              <table className="w-full text-right text-[11px] sm:text-xs border-collapse">
                <thead>
                  <tr className="bg-[#7C4BA0] text-white font-bold">
                    {headers.map((h, i) => (
                      <th
                        key={i}
                        className={`py-2 px-2 whitespace-nowrap ${
                          columnAligns[i] === 'center' ? 'text-center' : columnAligns[i] === 'left' ? 'text-left' : 'text-right'
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(headers.length, 1)} className="py-8 text-center text-[#6E7E96] bg-[#F8FAFD]">
                        لا توجد حركات مسجلة خلال الفترة المحددة.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, rowIdx) => (
                      <tr key={rowIdx} className={rowIdx % 2 === 1 ? 'bg-[#F4F7FC]' : 'bg-white'}>
                        {row.map((cell, cellIdx) => {
                          const align = columnAligns[cellIdx] || 'right';
                          const isTotalCol = isInvoice && cellIdx === row.length - 1;
                          return (
                            <td
                              key={cellIdx}
                              className={`py-2 px-2 num-tabular align-top break-words ${
                                align === 'center' ? 'text-center' : align === 'left' ? 'text-left' : 'text-right'
                              } ${isTotalCol ? 'font-bold text-[#0D5473]' : 'text-[#162033]'}`}
                            >
                              {cell}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Redesigned Invoice Totals Block */}
            {documentData.invoiceTotals && (
              <div className="mt-4 space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-[#E7F4FA] rounded-xl p-2.5 text-center">
                    <span className="text-[11px] text-[#4B5870] font-medium block">إجمالي الفاتورة</span>
                    <span className="text-sm font-bold text-[#0D5473] num-tabular mt-0.5 block">
                      {formatNum(documentData.invoiceTotals.invoiceTotal)} {currency}
                    </span>
                  </div>
                  <div className="bg-[#F2EBF7] rounded-xl p-2.5 text-center">
                    <span className="text-[11px] text-[#4B5870] font-medium block">الرصيد السابق</span>
                    <span className="text-sm font-bold text-[#4A2766] num-tabular mt-0.5 block">
                      {formatNum(documentData.invoiceTotals.previousBalance)} {currency}
                    </span>
                  </div>
                  <div className="bg-[#E8F6EE] rounded-xl p-2.5 text-center">
                    <span className="text-[11px] text-[#4B5870] font-medium block">المبلغ المدفوع</span>
                    <span className="text-sm font-bold text-[#115332] num-tabular mt-0.5 block">
                      {formatNum(documentData.invoiceTotals.paidAmount)} {currency}
                    </span>
                  </div>
                </div>
                <div className="bg-[#162033] text-white rounded-2xl px-4 py-3 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-bold">الرصيد المتبقي المستحق</span>
                  <span
                    className={`text-lg sm:text-xl font-bold num-tabular ${
                      documentData.invoiceTotals.remainingBalance > 0 ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'
                    }`}
                  >
                    {formatNum(documentData.invoiceTotals.remainingBalance)} {currency}
                  </span>
                </div>
              </div>
            )}

            {/* Statement / Closing Summary Boxes */}
            {!documentData.invoiceTotals && summaries.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {summaries.map((s, i) => (
                  <div
                    key={i}
                    className={`flex-1 min-w-[110px] p-2.5 rounded-xl text-center ${getSummaryTone(s.color)}`}
                  >
                    <span className="text-[11px] opacity-80 font-medium block">{s.label}</span>
                    <span className="text-sm font-bold num-tabular mt-0.5 block">{s.value}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Footer Note */}
            {includeNotes && documentData.footerNote && (
              <p className="mt-4 p-3 rounded-xl bg-[#F4F7FC] text-[11px] text-[#4B5870] text-center leading-relaxed">
                {documentData.footerNote}
              </p>
            )}

            {/* Signatures */}
            <div className="mt-6 flex justify-between text-xs text-[#4B5870] px-4">
              <div className="text-center">
                <p className="font-semibold">{documentData.signatures?.[0] || 'توقيع المستلم'}</p>
                <p className="mt-5 text-[#9AA8BC]">........................</p>
              </div>
              <div className="text-center">
                <p className="font-semibold">{documentData.signatures?.[1] || 'إدارة الحسابات'}</p>
                <p className="mt-5 text-[#9AA8BC]">........................</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
