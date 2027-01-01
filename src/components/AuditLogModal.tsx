import React, { useState, useMemo } from 'react';
import {
  History,
  X,
  Search,
  User,
  Clock,
  ChevronDown,
} from 'lucide-react';
import { AuditLog } from '../types/index.ts';
import { formatDateDMY } from '../utils/calculations.ts';
import { EmptyState } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

interface AuditLogModalProps {
  logs: AuditLog[];
  onClose: () => void;
}

export const AuditLogModal: React.FC<AuditLogModalProps> = ({ logs, onClose }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        const matchUser = log.userName.toLowerCase().includes(s);
        const matchDetails = log.details.toLowerCase().includes(s);
        if (!matchUser && !matchDetails) return false;
      }
      return true;
    });
  }, [logs, actionFilter, searchTerm]);

  const getActionBadge = (action: AuditLog['action']) => {
    switch (action) {
      case 'create':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#E8F6EE] text-[#16834D]">إضافة جديدة</span>;
      case 'update':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#E7F4FA] text-[#1D7AA3]">تعديل</span>;
      case 'delete':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#FCEEEF] text-[#C43D4B]">حذف</span>;
      case 'close_day':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#FEF6DF] text-[#9A6A00]">إقفال اليومية</span>;
      case 'reopen_day':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#E7F4FA] text-[#1D7AA3]">إلغاء إقفال</span>;
      case 'password_change':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#F2EBF7] text-[#6B3F8D]">كلمة المرور</span>;
      case 'login':
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EEF2F9] text-[#475569]">دخول</span>;
      default:
        return <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EEF2F9] text-[#475569]">{action}</span>;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#162033]/40 backdrop-blur-[2px]"
      dir="rtl"
    >
      <div className="surface-modal max-w-4xl w-full p-5 sm:p-6 text-right max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F2EBF7] text-[#7C4BA0] flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#162033]">{ar.audit.title}</h3>
              <p className="text-xs text-[#5B6B84]">{ar.audit.subtitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl bg-[#F4F6FB] text-[#5B6B84] hover:bg-[#E7EEF8] hover:text-[#162033] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="p-3 rounded-2xl bg-[#F4F6FB] flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#7C8AA0] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث في التفاصيل أو اسم المستخدم المسؤول..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-3 pr-9 py-2 text-xs bg-white rounded-xl text-[#162033] placeholder:text-[#7C8AA0]"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={actionFilter}
              onChange={e => setActionFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white rounded-xl font-bold text-[#334155]"
            >
              <option value="all">{ar.audit.allActions}</option>
              <option value="create">إضافة</option>
              <option value="update">تعديل</option>
              <option value="delete">حذف</option>
              <option value="close_day">إقفال اليومية</option>
              <option value="reopen_day">إعادة فتح اليومية</option>
              <option value="login">تسجيل دخول</option>
              <option value="password_change">تغيير كلمة المرور</option>
            </select>
            <span className="px-2.5 py-2 rounded-xl bg-[#E7F4FA] text-[#1D7AA3] text-xs font-bold num-tabular">
              {filteredLogs.length} سجل
            </span>
          </div>
        </div>

        {/* Logs List */}
        <div className="flex-1 overflow-y-auto space-y-2 pl-1">
          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={History}
              title={ar.audit.emptyAudit}
              description="سيتم توثيق كافة عمليات الإضافة والتعديل والحذف والإقفال هنا تلقائياً."
              tone="purple"
            />
          ) : (
            filteredLogs.map((log, idx) => {
              const isExpanded = expandedLogId === log.id;
              const hasDiff = log.oldValue || log.newValue;

              return (
                <div
                  key={log.id}
                  className={`p-3.5 rounded-2xl transition-colors ${
                    idx % 2 === 0 ? 'bg-[#F8FAFE]' : 'bg-white'
                  } hover:bg-[#EEF5FC]`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="shrink-0 mt-0.5">{getActionBadge(log.action)}</div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#162033]">{log.details}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5B6B84] mt-1.5 num-tabular">
                          <span className="flex items-center gap-1">
                            <User className="w-3 h-3" />
                            <span>{log.userName}</span>
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {new Date(log.timestamp).toLocaleTimeString('ar-EG', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              - {formatDateDMY(log.timestamp)}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {hasDiff && (
                      <button
                        onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                        className="text-[11px] text-[#1D7AA3] bg-[#E7F4FA] hover:bg-[#D5ECFA] px-2.5 py-1 rounded-lg font-bold shrink-0 flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <span>{isExpanded ? 'إخفاء القيم' : 'عرض القيم'}</span>
                        <ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>

                  {isExpanded && hasDiff && (
                    <div className="mt-3 p-3.5 rounded-xl bg-[#162033] text-[#E2E8F0] text-[11px] overflow-x-auto space-y-2">
                      {log.oldValue && (
                        <div>
                          <span className="text-[#FDA4AF] font-bold block mb-0.5">القيمة السابقة:</span>
                          <pre className="whitespace-pre-wrap">{log.oldValue}</pre>
                        </div>
                      )}
                      {log.newValue && (
                        <div>
                          <span className="text-[#86EFAC] font-bold block mb-0.5">القيمة الجديدة:</span>
                          <pre className="whitespace-pre-wrap">{log.newValue}</pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
