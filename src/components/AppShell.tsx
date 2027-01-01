import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Users,
  Coins,
  Receipt,
  FileText,
  BarChart3,
  Settings,
  Bell,
  LogOut,
  KeyRound,
  History,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  UserCheck,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { User, AppNotification } from '../types/index.ts';
import { formatDateDMY, formatCurrency } from '../utils/calculations.ts';
import { formatNotificationTime } from '../utils/notifications.ts';
import { ar } from '../i18n/ar.ts';

interface AppShellProps {
  currentUser: User;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  businessName: string;
  onLogout: () => void;
  onChangePasswordClick: () => void;
  onAuditLogClick: () => void;
  notifications: AppNotification[];
  onMarkNotificationsRead: () => void;
  onMarkSingleNotificationRead?: (id: string) => void;
  onViewAllNotifications?: () => void;
  todayCashDrawer: number;
  currency: string;
  selectedDate: string;
  onQuickAddOperation: () => void;
  children: React.ReactNode;
}

const ADMIN_NAV_ITEMS = [
  { id: 'dashboard', label: ar.nav.dashboard, shortLabel: 'الرئيسية', icon: LayoutDashboard },
  { id: 'operations', label: ar.nav.operations, shortLabel: 'المبيع', icon: FileSpreadsheet },
  { id: 'customers', label: ar.nav.customers, shortLabel: 'العملاء', icon: Users },
  { id: 'collections', label: ar.nav.collections, shortLabel: 'التحصيلات', icon: Coins },
  { id: 'expenses', label: ar.nav.expenses, shortLabel: 'المصاريف', icon: Receipt },
  { id: 'invoices', label: ar.nav.invoices, shortLabel: 'الفواتير', icon: FileText },
  { id: 'reports', label: ar.nav.reports, shortLabel: 'التقارير', icon: BarChart3 },
  { id: 'settings', label: ar.nav.settings, shortLabel: 'الإعدادات', icon: Settings },
];

// Compact 5-item bottom bar on mobile (+ floating Add Operation button)
const MOBILE_BOTTOM_ITEMS = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'operations', label: 'المبيع', icon: FileSpreadsheet },
  { id: 'customers', label: 'العملاء', icon: Users },
  { id: 'collections', label: 'التحصيلات', icon: Coins },
  { id: 'reports', label: 'المزيد', icon: BarChart3 },
];

export const AppShell: React.FC<AppShellProps> = ({
  currentUser,
  activeTab,
  setActiveTab,
  businessName,
  onLogout,
  onChangePasswordClick,
  onAuditLogClick,
  notifications,
  onMarkNotificationsRead,
  onMarkSingleNotificationRead,
  onViewAllNotifications,
  todayCashDrawer,
  currency,
  selectedDate,
  onQuickAddOperation,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notificationsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notificationsOpen]);

  const unreadCount = notifications.filter(n => !n.read).length;
  const isAdmin = currentUser.role === 'admin';
  const currentSection = ADMIN_NAV_ITEMS.find(i => i.id === activeTab);

  return (
    <div className="min-h-dvh bg-[#F4F6FB] text-[#162033] flex font-sans" dir="rtl">
      {/* Desktop Collapsible Right Sidebar (Admin only) */}
      {isAdmin && (
        <aside
          className={`no-print hidden lg:flex flex-col sticky top-0 h-dvh bg-white shadow-[0_0_24px_rgba(22,32,51,0.04)] z-30 shrink-0 transition-all duration-200 ease-out ${
            sidebarCollapsed ? 'w-[80px]' : 'w-[256px]'
          }`}
        >
          {/* Brand Area */}
          <div className="h-[72px] px-4 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#2596C4] text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-[0_4px_12px_rgba(37,150,196,0.28)]">
                دفتر
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#162033] truncate">{businessName}</p>
                  <p className="text-[11px] text-[#6E7E96] truncate">إدارة المبيعات والحسابات</p>
                </div>
              )}
            </div>
          </div>

          {/* Nav Links */}
          <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
            {ADMIN_NAV_ITEMS.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`w-full flex items-center gap-3 h-11 rounded-xl text-sm font-semibold transition-all duration-150 cursor-pointer select-none ${
                    sidebarCollapsed ? 'justify-center px-0' : 'px-3.5'
                  } ${
                    isActive
                      ? 'bg-[#E7F4FA] text-[#0D5473]'
                      : 'text-[#4B5870] hover:bg-[#F2F5FA] hover:text-[#162033]'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 shrink-0 ${
                      isActive ? 'text-[#2596C4]' : 'text-[#6E7E96]'
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          {/* Cash Drawer Quick Pill & Collapse Toggle */}
          <div className="p-3 space-y-2 shrink-0">
            {!sidebarCollapsed && (
              <div className="bg-[#E8F6EE] rounded-2xl p-3.5">
                <p className="text-[11px] font-medium text-[#115332]">النقدية بالدرج اليوم</p>
                <p className="text-base font-bold text-[#115332] num-tabular mt-0.5 truncate">
                  {formatCurrency(todayCashDrawer, currency)}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSidebarCollapsed(v => !v)}
              className="w-full h-10 rounded-xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#4B5870] flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer select-none transition-colors"
              aria-label={sidebarCollapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
            >
              {sidebarCollapsed ? (
                <PanelRightOpen className="w-4 h-4" />
              ) : (
                <>
                  <PanelRightClose className="w-4 h-4" />
                  <span>طي القائمة</span>
                </>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
        {/* Clean Minimal Top Bar */}
        <header className="no-print sticky top-0 z-20 pt-safe min-h-[60px] lg:min-h-[68px] bg-white/95 backdrop-blur-md shadow-[0_1px_10px_rgba(22,32,51,0.035)] px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left-in-RTL (Start): Section Title / Mobile Brand */}
          <div className="flex items-center gap-3 min-w-0">
            {!isAdmin && (
              <div className="w-9 h-9 rounded-xl bg-[#2596C4] text-white flex items-center justify-center font-bold text-xs shrink-0">
                دفتر
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-[#162033] truncate">
                {isAdmin ? currentSection?.label || ar.appName : businessName}
              </p>
              <p className="text-[11px] text-[#6E7E96] truncate hidden sm:block num-tabular">
                {formatDateDMY(selectedDate)}
                {' · '}
                {isAdmin ? businessName : 'بوابة حساب العميل (للقراءة فقط)'}
              </p>
            </div>
          </div>

          {/* End: Compact User & Utility Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={onAuditLogClick}
                title={ar.nav.auditLog}
                aria-label={ar.nav.auditLog}
                className="w-9 h-9 rounded-xl bg-[#EEF2F8] hover:bg-[#F2EBF7] text-[#4B5870] hover:text-[#7C4BA0] flex items-center justify-center cursor-pointer transition-colors"
              >
                <History className="w-4 h-4" />
              </button>
            )}

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !notificationsOpen;
                  setNotificationsOpen(nextOpen);
                  if (isAdmin && nextOpen && unreadCount > 0) {
                    onMarkNotificationsRead();
                  }
                }}
                title="الإشعارات"
                aria-label="الإشعارات"
                className={`relative w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                  unreadCount > 0
                    ? 'bg-[#E7F4FA] text-[#2596C4] hover:bg-[#D5ECF7]'
                    : 'bg-[#EEF2F8] hover:bg-[#E7F4FA] text-[#4B5870] hover:text-[#2596C4]'
                }`}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 bg-[#C43D4B] text-white rounded-full text-[10px] font-bold flex items-center justify-center num-tabular">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  className="surface-modal fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-[64px] sm:top-auto sm:mt-2 sm:w-80 rounded-2xl py-3 z-50 page-enter"
                  onClick={e => e.stopPropagation()}
                >
                  <div className="px-4 pb-2 flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-[#162033]">
                      {isAdmin ? ar.audit.notificationsTitle : ar.audit.customerNotificationsTitle}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkNotificationsRead}
                        className="text-[11px] font-semibold text-[#2596C4] hover:underline cursor-pointer"
                      >
                        {ar.audit.markAllRead}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto px-2 space-y-1">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-[#6E7E96]">
                        {isAdmin ? ar.audit.noNotifications : ar.audit.noCustomerNotifications}
                      </p>
                    ) : isAdmin ? (
                      notifications.slice(0, 10).map(n => (
                        <div
                          key={n.id}
                          className={`p-2.5 rounded-xl text-xs flex items-start gap-2.5 ${
                            !n.read ? 'bg-[#E7F4FA]' : 'bg-[#F8FAFD]'
                          }`}
                        >
                          <div className="w-7 h-7 rounded-lg bg-white text-[#2596C4] flex items-center justify-center shrink-0">
                            <UserCheck className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[#162033] font-medium truncate">
                              دخول العميل: <strong>{n.userName}</strong>
                            </p>
                            <p className="text-[11px] text-[#6E7E96] mt-0.5 num-tabular">
                              {formatNotificationTime(n.timestamp)}
                            </p>
                          </div>
                        </div>
                      ))
                    ) : (
                      notifications.slice(0, 10).map(n => {
                        const isPayment = n.kind === 'collection_added';
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              if (!n.read && onMarkSingleNotificationRead) {
                                onMarkSingleNotificationRead(n.id);
                              }
                            }}
                            className={`w-full text-right p-2.5 rounded-xl text-xs flex items-start gap-2.5 transition-colors cursor-pointer ${
                              !n.read
                                ? 'bg-[#E7F4FA] hover:bg-[#D9EEF8]'
                                : 'bg-[#F8FAFD] hover:bg-[#EEF2F8]'
                            }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isPayment
                                  ? 'bg-[#E8F6EE] text-[#115332]'
                                  : 'bg-[#F2EBF7] text-[#7C4BA0]'
                              }`}
                            >
                              {isPayment ? (
                                <Coins className="w-4 h-4" />
                              ) : (
                                <ShoppingBag className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[#162033] font-bold leading-snug">
                                  {n.title || (isPayment ? 'دفعة سداد جديدة' : 'عملية بيع جديدة')}
                                </p>
                                {!n.read && (
                                  <span className="w-2 h-2 rounded-full bg-[#2596C4] shrink-0 mt-1" />
                                )}
                              </div>
                              {n.message && (
                                <p className="text-[11px] text-[#4B5870] mt-0.5 leading-relaxed line-clamp-2">
                                  {n.message}
                                </p>
                              )}
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="text-[10px] text-[#6E7E96] num-tabular">
                                  {formatNotificationTime(n.timestamp)}
                                </span>
                                {typeof n.amount === 'number' && n.amount > 0 && (
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md num-tabular ${
                                      isPayment
                                        ? 'bg-[#E8F6EE] text-[#115332]'
                                        : 'bg-white text-[#0D5473]'
                                    }`}
                                  >
                                    {formatCurrency(n.amount, currency)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                  {!isAdmin && onViewAllNotifications && notifications.length > 0 && (
                    <div className="px-3 pt-2 mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          onViewAllNotifications();
                        }}
                        className="w-full h-9 rounded-xl bg-[#EEF2F8] hover:bg-[#E7F4FA] text-[#0D5473] text-xs font-bold cursor-pointer transition-colors"
                      >
                        {ar.audit.viewAllNotifications}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onChangePasswordClick}
              title="تغيير كلمة المرور"
              aria-label="تغيير كلمة المرور"
              className="w-9 h-9 rounded-xl bg-[#EEF2F8] hover:bg-[#FDF5E6] text-[#4B5870] hover:text-[#9A6512] flex items-center justify-center cursor-pointer transition-colors"
            >
              <KeyRound className="w-4 h-4" />
            </button>

            <div className="hidden md:flex items-center gap-1.5 px-3 h-9 rounded-xl bg-[#F2EBF7] text-[#4A2766] text-xs font-semibold">
              {isAdmin ? <ShieldCheck className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
              <span className="max-w-[120px] truncate">{currentUser.name || currentUser.username}</span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              title={ar.nav.logout}
              className="h-9 px-3 rounded-xl bg-[#FCEEEF] hover:bg-[#F9DDE0] text-[#89212C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors select-none"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{ar.nav.logout}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className={`flex-1 w-full max-w-[1280px] mx-auto p-4 sm:p-6 ${isAdmin ? 'pb-28 lg:pb-8' : 'pb-8'}`}>
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation & Floating Add Operation Button (Admin only) */}
      {isAdmin && (
        <>
          {/* Mobile "More" Drawer Sheet */}
          {mobileMoreOpen && (
            <div
              className="no-print lg:hidden fixed inset-0 z-40 bg-[#162033]/35 backdrop-blur-[2px] flex items-end"
              onClick={() => setMobileMoreOpen(false)}
            >
              <div
                className="w-full bg-white rounded-t-3xl p-5 pb-28 pb-safe shadow-[0_-12px_36px_rgba(22,32,51,0.14)] page-enter"
                onClick={e => e.stopPropagation()}
              >
                <div className="w-10 h-1 bg-[#DCE3EE] rounded-full mx-auto mb-4" />
                <p className="text-xs font-semibold text-[#6E7E96] mb-3 px-1">أقسام إضافية</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'expenses', label: ar.nav.expenses, icon: Receipt, tone: 'bg-[#FCEEEF] text-[#89212C]' },
                    { id: 'invoices', label: ar.nav.invoices, icon: FileText, tone: 'bg-[#F2EBF7] text-[#4A2766]' },
                    { id: 'reports', label: ar.nav.reports, icon: BarChart3, tone: 'bg-[#E7F4FA] text-[#0D5473]' },
                    { id: 'settings', label: ar.nav.settings, icon: Settings, tone: 'bg-[#EEF2F8] text-[#162033]' },
                  ].map(item => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMoreOpen(false);
                        }}
                        className={`flex items-center gap-3 p-3.5 rounded-2xl text-sm font-semibold cursor-pointer transition-colors ${
                          active ? 'bg-[#E7F4FA] text-[#0D5473]' : 'bg-[#F4F6FB] text-[#162033]'
                        }`}
                      >
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.tone}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Floating Action Button: Add Operation (Mobile) */}
          <button
            type="button"
            onClick={onQuickAddOperation}
            aria-label="إضافة عملية بيع جديدة"
            className="no-print mobile-fab lg:hidden fixed fab-safe-bottom left-4 z-30 w-14 h-14 rounded-2xl bg-[#2596C4] hover:bg-[#1E7FA7] text-white flex items-center justify-center shadow-[0_10px_24px_rgba(37,150,196,0.38)] active:scale-95 transition-transform cursor-pointer select-none"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>

          {/* Mobile Bottom Navigation Bar */}
          <nav
            className="no-print mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(22,32,51,0.06)] px-2 pt-1.5 pb-safe"
            aria-label="التنقل الرئيسي"
          >
            <div className="grid grid-cols-5 gap-1">
              {MOBILE_BOTTOM_ITEMS.map(item => {
                const Icon = item.icon;
                const isMore = item.id === 'reports' && item.label === 'المزيد';
                const isActive = isMore
                  ? ['expenses', 'invoices', 'reports', 'settings'].includes(activeTab)
                  : activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (isMore) {
                        setMobileMoreOpen(v => !v);
                      } else {
                        setMobileMoreOpen(false);
                        setActiveTab(item.id);
                      }
                    }}
                    className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[10px] font-semibold cursor-pointer select-none transition-colors ${
                      isActive ? 'bg-[#E7F4FA] text-[#0D5473]' : 'text-[#6E7E96]'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${isActive ? 'text-[#2596C4]' : 'text-[#6E7E96]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}
    </div>
  );
};
