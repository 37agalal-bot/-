import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from 'react';
import { AppShell } from './components/AppShell.tsx';
import { LoginModal, GoogleRecoveryResult } from './components/LoginModal.tsx';
import { FirstSetupScreen } from './components/FirstSetupScreen.tsx';
import { ToastProvider, useToast } from './components/Toast.tsx';
import { storageService } from './services/storage.ts';
import { testConnection, signInWithGoogleForRecovery, signOutGoogle } from './firebase.ts';
import { RefreshCw, WifiOff } from 'lucide-react';

const DashboardView = lazy(() =>
  import('./components/DashboardView.tsx').then(m => ({ default: m.DashboardView }))
);
const DailyOperationsSheet = lazy(() =>
  import('./components/DailyOperationsSheet.tsx').then(m => ({ default: m.DailyOperationsSheet }))
);
const CollectionsView = lazy(() =>
  import('./components/CollectionsView.tsx').then(m => ({ default: m.CollectionsView }))
);
const ExpensesView = lazy(() =>
  import('./components/ExpensesView.tsx').then(m => ({ default: m.ExpensesView }))
);
const DailyClosingView = lazy(() =>
  import('./components/DailyClosingView.tsx').then(m => ({ default: m.DailyClosingView }))
);
const CustomersView = lazy(() =>
  import('./components/CustomersView.tsx').then(m => ({ default: m.CustomersView }))
);
const CustomerPortalView = lazy(() =>
  import('./components/CustomerPortalView.tsx').then(m => ({ default: m.CustomerPortalView }))
);
const BackupSettingsView = lazy(() =>
  import('./components/BackupSettingsView.tsx').then(m => ({ default: m.BackupSettingsView }))
);
const AuditLogModal = lazy(() =>
  import('./components/AuditLogModal.tsx').then(m => ({ default: m.AuditLogModal }))
);
const ChangePasswordModal = lazy(() =>
  import('./components/ChangePasswordModal.tsx').then(m => ({ default: m.ChangePasswordModal }))
);

function ViewFallback() {
  return (
    <div className="surface-card rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-[#5B6B84]">
      <div className="w-8 h-8 rounded-xl bg-[#E7F4FA] animate-pulse" />
      <p className="text-xs font-bold">جاري تحميل القسم...</p>
    </div>
  );
}

function withTimeout<T>(promise: Promise<T>, ms = 12000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('timeout'));
    }, ms);
    promise.then(
      val => {
        window.clearTimeout(timer);
        resolve(val);
      },
      err => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}
import {
  User,
  Customer,
  Operation,
  Collection,
  Expense,
  SupplierInvoice,
  DailyClosing,
  AuditLog,
  AppNotification,
  LoginNotification,
  AppSettings,
  CustomerStatus,
} from './types/index.ts';
import { verifyPassword, generateSalt, hashPassword } from './utils/crypto.ts';
import { toISODateString, calculateDailyClosing } from './utils/calculations.ts';
import { showBrowserNotification } from './utils/notifications.ts';
import { ar } from './i18n/ar.ts';

const SESSION_USER_KEY = 'app_ledger_active_user_v2';

function safeGetSession(): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(SESSION_USER_KEY)
      : null;
  } catch {
    return null;
  }
}

function safeSetSession(userId: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_USER_KEY, userId);
    }
  } catch {
    // Ignore storage denial in strict in-app browsers
  }
}

function safeRemoveSession(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SESSION_USER_KEY);
    }
  } catch {
    // Ignore storage denial in strict in-app browsers
  }
}

export default function App() {
  return (
    <ToastProvider>
      <MainApp />
    </ToastProvider>
  );
}

function MainApp() {
  const { showToast } = useToast();

  // Core Application Data State
  const [isSystemSetup, setIsSystemSetup] = useState<boolean | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [closings, setClosings] = useState<DailyClosing[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<LoginNotification[]>([]);
  const [customerNotifications, setCustomerNotifications] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const seenCustomerNotifIdsRef = useRef<Set<string> | null>(null);

  // View Navigation & Date State
  const [selectedDate, setSelectedDate] = useState<string>(toISODateString(new Date()));
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<string>('');
  const [quickAddOperationTrigger, setQuickAddOperationTrigger] = useState<boolean>(false);
  const [customerNotifTabSignal, setCustomerNotifTabSignal] = useState<number>(0);

  // Modals State
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [changePasswordModalOpen, setChangePasswordModalOpen] = useState(false);

  // Load all data from Firestore storage service
  const refreshAllData = useCallback(async (overrideUserId?: string) => {
    setConnectionError('');
    try {
      const isSetup = await withTimeout(storageService.isSystemSetup(), 12000);
      setIsSystemSetup(isSetup);

      if (!isSetup) {
        setIsLoading(false);
        return;
      }

      // Fast path on shared links: if not logged in yet, show login immediately without loading all collections
      const activeUserId = overrideUserId || safeGetSession();
      if (!activeUserId) {
        setIsLoading(false);
        return;
      }

      const [
        loadedUsers,
        loadedCustomers,
        loadedOps,
        loadedCols,
        loadedExp,
        loadedInv,
        loadedClosings,
        loadedAudit,
        loadedNotifs,
        loadedSettings,
      ] = await withTimeout(
        Promise.all([
          storageService.getUsers(),
          storageService.getCustomers(),
          storageService.getOperations(),
          storageService.getCollections(),
          storageService.getExpenses(),
          storageService.getInvoices(),
          storageService.getAllClosings(),
          storageService.getAuditLogs(),
          storageService.getNotifications(),
          storageService.getSettings(),
        ]),
        15000
      );

      setUsers(loadedUsers);
      setCustomers(loadedCustomers);
      setOperations(loadedOps);
      setCollections(loadedCols);
      setExpenses(loadedExp);
      setInvoices(loadedInv);
      setClosings(loadedClosings);
      setAuditLogs(loadedAudit);
      setNotifications(loadedNotifs);
      setSettings(loadedSettings);

      const found = loadedUsers.find(u => u.id === activeUserId);
      if (found) {
        if (found.status === 'suspended') {
          safeRemoveSession();
          setCurrentUser(null);
        } else {
          setCurrentUser(found);
          if (found.role === 'customer') {
            setActiveTab('portal');
          }
        }
      } else {
        safeRemoveSession();
        setCurrentUser(null);
      }
    } catch (err) {
      console.error('Error loading data:', err);
      setConnectionError('تعذر الاتصال بقاعدة البيانات حالياً. يرجى التحقق من اتصال الإنترنت ثم المحاولة مرة أخرى.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    testConnection().catch(() => {});
    refreshAllData();
  }, [refreshAllData]);

  // Quietly refresh only customer-visible ledger collections when a new real-time notification arrives
  const refreshCustomerLedgerSilently = useCallback(async () => {
    try {
      const [loadedCustomers, loadedOps, loadedCols] = await Promise.all([
        storageService.getCustomers(),
        storageService.getOperations(),
        storageService.getCollections(),
      ]);
      setCustomers(loadedCustomers);
      setOperations(loadedOps);
      setCollections(loadedCols);
    } catch {
      // Non-fatal background sync error
    }
  }, []);

  // Real-time customer account notifications via Firestore onSnapshot
  useEffect(() => {
    const isCustomer = currentUser?.role === 'customer' && Boolean(currentUser.customerId);
    if (!isCustomer || !currentUser?.customerId) {
      seenCustomerNotifIdsRef.current = null;
      setCustomerNotifications([]);
      return;
    }

    const customerId = currentUser.customerId;
    seenCustomerNotifIdsRef.current = null;

    const unsubscribe = storageService.subscribeCustomerNotifications(
      customerId,
      incoming => {
        setCustomerNotifications(incoming);

        if (seenCustomerNotifIdsRef.current === null) {
          seenCustomerNotifIdsRef.current = new Set(incoming.map(n => n.id));
          return;
        }

        const newlyArrived = incoming.filter(n => !seenCustomerNotifIdsRef.current!.has(n.id));
        if (newlyArrived.length === 0) return;

        newlyArrived.forEach(n => seenCustomerNotifIdsRef.current!.add(n.id));
        const latest = newlyArrived[0];
        const title = latest.title || 'تحديث جديد في حسابك';
        const body = latest.message || 'تمت إضافة بيانات جديدة إلى حسابك.';

        showToast(`${title}: ${body}`, 'info');
        showBrowserNotification(title, body, latest.id);
        refreshCustomerLedgerSilently();
      },
      err => {
        console.warn('Customer real-time notification error:', err);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.customerId, showToast, refreshCustomerLedgerSilently]);

  // Is day locked?
  const isDayClosed = useMemo(() => {
    const found = closings.find(c => c.date === selectedDate);
    return found ? found.isClosed : false;
  }, [closings, selectedDate]);

  // Daily Closing for selected date
  const selectedDateClosing = useMemo(() => {
    const found = closings.find(c => c.date === selectedDate);
    return calculateDailyClosing(selectedDate, operations, collections, expenses, invoices, found);
  }, [selectedDate, operations, collections, expenses, invoices, closings]);

  // One-time Setup Complete Handler
  const handleFirstSetupComplete = async (
    businessName: string,
    adminUsername: string,
    passwordHash: string,
    salt: string
  ) => {
    const adminUser = await storageService.setupSystem(businessName, adminUsername, passwordHash, salt);
    setCurrentUser(adminUser);
    safeSetSession(adminUser.id);
    setIsSystemSetup(true);
    await refreshAllData(adminUser.id);
    showToast(`تمت تهيئة وتشغيل النظام للمنشأة: "${businessName}" بنجاح!`, 'success');
  };

  // Google Sign-In Error Translator
  const formatGoogleAuthError = (err: any): string => {
    const code = String(err?.code || '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'تم إغلاق نافذة تسجيل الدخول عبر Google قبل إتمام التحقق.';
    }
    if (code === 'auth/popup-blocked') {
      return 'حظر المتصفح النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'هذا النطاق غير مضاف في قائمة النطاقات المسموح بها (Authorized domains) داخل إعدادات Firebase Authentication.';
    }
    return 'تعذر التحقق عبر Google حالياً. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.';
  };

  // Admin Password Recovery via Google
  const handleRecoverAdminWithGoogle = async (): Promise<GoogleRecoveryResult> => {
    try {
      const admin = await storageService.getPrimaryAdmin();
      if (!admin) {
        return { success: false, error: 'لا يوجد حساب مدير موقع مسجل حالياً في قاعدة البيانات.' };
      }
      if (!admin.recoveryEmail) {
        return {
          success: false,
          error: 'لم يتم ربط بريد Google بحساب المدير بعد. يمكنك ربطه من صفحة الإعدادات بعد الدخول.',
        };
      }

      const identity = await signInWithGoogleForRecovery();
      if (!identity.email || !identity.emailVerified) {
        await signOutGoogle();
        return { success: false, error: 'تعذر تأكيد البريد الإلكتروني لحساب Google.' };
      }

      if (identity.email !== admin.recoveryEmail.trim().toLowerCase()) {
        await signOutGoogle();
        return {
          success: false,
          error: 'حساب Google المختار غير مرتبط بحساب مدير الموقع. يرجى اختيار الحساب الصحيح.',
        };
      }

      return {
        success: true,
        adminId: admin.id,
        adminUsername: admin.username,
        verifiedEmail: identity.email,
      };
    } catch (err: any) {
      return { success: false, error: formatGoogleAuthError(err) };
    }
  };

  const handleResetAdminPasswordAfterGoogle = async (
    adminId: string,
    newPassword: string,
    verifiedEmail: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const salt = generateSalt();
      const hash = await hashPassword(newPassword, salt);
      await storageService.resetAdminPasswordByGoogle(adminId, hash, salt, verifiedEmail);
      await signOutGoogle();
      showToast('تمت إعادة تعيين كلمة مرور المدير بنجاح عبر Google!', 'success');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'تعذر حفظ كلمة المرور الجديدة.' };
    }
  };

  const handleUpdateAdminRecoveryEmail = async (email: string) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    const clean = email.trim().toLowerCase();
    if (clean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      showToast('يرجى إدخال بريد إلكتروني صحيح.', 'error');
      return;
    }
    try {
      const updated = await storageService.updateAdminRecoveryEmail(currentUser.id, clean);
      setCurrentUser(updated);
      showToast(
        clean ? 'تم حفظ بريد Google لاستعادة كلمة المرور بنجاح.' : 'تم إلغاء ربط بريد الاستعادة.',
        'success'
      );
    } catch {
      showToast('تعذر حفظ بريد الاستعادة حالياً.', 'error');
    }
  };

  const handleLinkGoogleAccount = async () => {
    if (!currentUser || currentUser.role !== 'admin') return;
    try {
      const identity = await signInWithGoogleForRecovery();
      await signOutGoogle();
      if (!identity.email || !identity.emailVerified) {
        showToast('تعذر التحقق من بريد حساب Google.', 'error');
        return;
      }
      const updated = await storageService.updateAdminRecoveryEmail(currentUser.id, identity.email);
      setCurrentUser(updated);
      showToast(`تم ربط حساب المدير ببريد Google: ${identity.email}`, 'success');
    } catch (err: any) {
      showToast(formatGoogleAuthError(err), 'error');
    }
  };

  // User Authentication Handler
  const handleLogin = async (
    username: string,
    pass: string,
    expectedRole?: 'customer' | 'admin'
  ): Promise<{ success: boolean; error?: string }> => {
    const targetUser = await storageService.getUserByUsername(username);
    if (!targetUser) {
      return { success: false, error: ar.auth.invalidCredentials };
    }

    if (expectedRole && targetUser.role !== expectedRole) {
      return {
        success: false,
        error:
          expectedRole === 'customer'
            ? 'بيانات الدخول غير صحيحة أو ليست لحساب عميل.'
            : 'بيانات الدخول غير صحيحة أو لا تملك صلاحية مدير الموقع.',
      };
    }

    if (targetUser.status === 'suspended') {
      return { success: false, error: 'هذا الحساب موقوف، يرجى مراجعة إدارة المنشأة.' };
    }

    const isValid = await verifyPassword(pass, targetUser.salt, targetUser.passwordHash);
    if (!isValid) {
      return { success: false, error: ar.auth.invalidCredentials };
    }

    // Update user login timestamp
    targetUser.lastLoginAt = new Date().toISOString();
    await storageService.saveUser(targetUser);

    setCurrentUser(targetUser);
    safeSetSession(targetUser.id);

    // Audit log
    await storageService.addAuditLog({
      userId: targetUser.id,
      userName: targetUser.name,
      action: 'login',
      entityType: 'user',
      entityId: targetUser.id,
      details: `تسجيل دخول ناجح للمستخدم (${targetUser.role === 'admin' ? 'مشرف' : 'عميل'})`,
    }).catch(() => {});

    // If customer logged in, send admin notification
    if (targetUser.role === 'customer') {
      await storageService.addNotification({
        customerId: targetUser.customerId,
        userName: targetUser.name,
        userRole: 'customer',
      }).catch(() => {});
      setActiveTab('portal');
    } else {
      setActiveTab('dashboard');
    }

    await refreshAllData(targetUser.id);
    showToast(`مرحباً بك، ${targetUser.name}!`, 'success');
    return { success: true };
  };

  const handleLogout = () => {
    safeRemoveSession();
    seenCustomerNotifIdsRef.current = null;
    setCustomerNotifications([]);
    setCurrentUser(null);
    setActiveTab('dashboard');
    showToast('تم تسجيل الخروج بنجاح.', 'info');
  };

  const handleQuickAddOperation = useCallback(() => {
    setActiveTab('operations');
    setQuickAddOperationTrigger(true);
  }, []);

  // Password Change Handler
  const handlePasswordChange = async (newPass: string) => {
    if (!currentUser) return;
    const salt = generateSalt();
    const hash = await hashPassword(newPass, salt);

    const updatedUser: User = {
      ...currentUser,
      passwordHash: hash,
      salt,
      mustChangePassword: false,
    };

    await storageService.saveUser(updatedUser);
    setCurrentUser(updatedUser);

    await storageService.addAuditLog({
      userId: updatedUser.id,
      userName: updatedUser.name,
      action: 'password_change',
      entityType: 'user',
      entityId: updatedUser.id,
      details: 'تغيير وتحديث كلمة المرور لحساب المستخدم',
    });

    setChangePasswordModalOpen(false);
    showToast('تم تحديث كلمة المرور بنجاح!', 'success');
  };

  // Save Operations
  const handleSaveOperation = async (op: Operation) => {
    if (!currentUser) return;
    await storageService.saveOperation(op, currentUser.id, currentUser.name, settings?.currency || 'ج.م');
    await refreshAllData();
    showToast(ar.common.savedSuccessfully, 'success');
  };

  const handleSaveOperationsBatch = async (newOps: Operation[], newCustomers: Customer[]) => {
    if (!currentUser) return;
    const res = await storageService.saveOperationsBatch(
      newOps,
      newCustomers,
      currentUser.id,
      currentUser.name,
      settings?.currency || 'ج.م'
    );
    await refreshAllData();
    showToast(
      `تم حفظ ${res.addedOperations} عملية بيع بنجاح${
        res.addedCustomers > 0 ? ` وإنشاء ${res.addedCustomers} عميل جديد` : ''
      }!`,
      'success'
    );
  };

  const handleDeleteOperation = async (id: string) => {
    if (!currentUser) return;
    await storageService.deleteOperation(id, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.deletedSuccessfully, 'info');
  };

  // Save Collections
  const handleSaveCollection = async (col: Collection) => {
    if (!currentUser) return;
    await storageService.saveCollection(col, currentUser.id, currentUser.name, settings?.currency || 'ج.م');
    await refreshAllData();
    showToast(ar.common.savedSuccessfully, 'success');
  };

  const handleDeleteCollection = async (id: string) => {
    if (!currentUser) return;
    await storageService.deleteCollection(id, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.deletedSuccessfully, 'info');
  };

  // Save Expenses
  const handleSaveExpense = async (exp: Expense) => {
    if (!currentUser) return;
    await storageService.saveExpense(exp, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.savedSuccessfully, 'success');
  };

  const handleDeleteExpense = async (id: string) => {
    if (!currentUser) return;
    await storageService.deleteExpense(id, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.deletedSuccessfully, 'info');
  };

  // Save Supplier Invoices
  const handleSaveInvoice = async (inv: SupplierInvoice) => {
    if (!currentUser) return;
    await storageService.saveInvoice(inv, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.savedSuccessfully, 'success');
  };

  const handleDeleteInvoice = async (id: string) => {
    if (!currentUser) return;
    await storageService.deleteInvoice(id, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.deletedSuccessfully, 'info');
  };

  // Toggle Day Closing
  const handleToggleDayClosing = async (date: string, lock: boolean, notes?: string) => {
    if (!currentUser || currentUser.role !== 'admin') return;

    const currentMetrics = calculateDailyClosing(date, operations, collections, expenses, invoices);
    const updatedClosing: DailyClosing = {
      ...currentMetrics,
      isClosed: lock,
      closedAt: lock ? new Date().toISOString() : undefined,
      closedByUserId: lock ? currentUser.id : undefined,
      closedByUserName: lock ? currentUser.name : undefined,
      notes: notes || '',
    };

    await storageService.saveDailyClosing(updatedClosing, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(lock ? 'تم إقفال اليومية بنجاح!' : 'تم إعادة فتح اليومية للتعديل.', 'success');
  };

  // Customers Management
  const handleSaveCustomer = async (cust: Customer) => {
    if (!currentUser) return;
    await storageService.saveCustomer(cust, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.savedSuccessfully, 'success');
  };

  const handleDeleteCustomer = async (id: string) => {
    if (!currentUser) return;
    await storageService.deleteCustomer(id, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(ar.common.deletedSuccessfully, 'info');
  };

  const handleToggleCustomerStatus = async (customerId: string, status: CustomerStatus) => {
    if (!currentUser) return;
    await storageService.toggleCustomerStatus(customerId, status, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(status === 'active' ? 'تم تنشيط حساب العميل بنجاح' : 'تم إيقاف حساب العميل بنجاح', 'info');
  };

  const handleResetCustomerPassword = async (
    customerId: string,
    passwordHash: string,
    salt: string,
    plainPreview: string
  ) => {
    if (!currentUser) return;
    await storageService.resetCustomerPassword(
      customerId,
      passwordHash,
      salt,
      plainPreview,
      currentUser.id,
      currentUser.name
    );
    await refreshAllData();
    showToast('تمت إعادة تعيين كلمة مرور العميل بنجاح', 'success');
  };

  const handleBatchImportCustomers = async (newCustomers: Customer[], newUsers: User[]) => {
    if (!currentUser) return { added: 0, skipped: 0 };
    const res = await storageService.saveCustomersBatch(newCustomers, newUsers, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast(`تم استيراد ${res.added} عميل بنجاح${res.skipped > 0 ? ` (تم تخطي ${res.skipped} مكرر)` : ''}`, 'success');
    return res;
  };

  const handleQuickAddCustomer = async (name: string, phone?: string): Promise<Customer> => {
    const newCust: Customer = {
      id: 'cust_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      name,
      phone: phone || '',
      initialBalance: 0,
      currentBalance: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'active',
    };
    if (currentUser) {
      await storageService.saveCustomer(newCust, currentUser.id, currentUser.name);
    }
    await refreshAllData();
    return newCust;
  };

  // Customer Credentials Generation (atomic save to both /customers and /users)
  const handleSaveCustomerCredentials = async (
    customerId: string,
    username: string,
    passwordHash: string,
    salt: string,
    plainPassword?: string
  ) => {
    const cleanUsername = username.trim().toLowerCase();
    const customer = await storageService.getCustomerById(customerId);
    if (!customer) return;

    const existingOwner = await storageService.getUserByUsername(cleanUsername);
    if (existingOwner && existingOwner.customerId !== customerId) {
      showToast('اسم المستخدم هذا مستخدم بالفعل لحساب آخر. اختر اسماً مختلفاً.', 'error');
      throw new Error('اسم المستخدم مستخدم بالفعل لحساب آخر.');
    }

    const updatedCustomer: Customer = {
      ...customer,
      hasLoginAccount: true,
      username: cleanUsername,
      passwordHash,
      salt,
      ...(plainPassword ? { plainPasswordPreview: plainPassword } : {}),
      updatedAt: new Date().toISOString(),
    };

    if (currentUser) {
      await storageService.saveCustomer(updatedCustomer, currentUser.id, currentUser.name);
    }

    await refreshAllData();
    showToast('تم تفعيل وتحديث بيانات حساب العميل في قاعدة البيانات بنجاح!', 'success');
  };

  // Settings
  const handleSaveSettings = async (newSettings: AppSettings) => {
    if (!currentUser) return;
    await storageService.saveSettings(newSettings, currentUser.id, currentUser.name);
    setSettings(newSettings);
    showToast('تم حفظ إعدادات المنشأة وترويسة المطبوعات!', 'success');
  };

  // Clean wipe & re-setup
  const handleClearAllData = async () => {
    if (!currentUser) return;
    await storageService.clearAllData(currentUser.id, currentUser.name);
    safeRemoveSession();
    setCurrentUser(null);
    setIsSystemSetup(false);
    showToast('تم مسح وتصفير كافة البيانات بنجاح! يمكنك الآن إعادة تهيئة المنشأة.', 'info');
  };

  // Import JSON
  const handleImportJson = async (data: any) => {
    if (!currentUser) return;
    await storageService.importAllData(data, currentUser.id, currentUser.name);
    await refreshAllData();
    showToast('تمت استعادة كافة البيانات من ملف النسخة الاحتياطية بنجاح!', 'success');
  };

  // Notifications mark read (scoped by role/customer)
  const handleMarkNotificationsRead = async () => {
    if (!currentUser) return;
    if (currentUser.role === 'customer' && currentUser.customerId) {
      setCustomerNotifications(prev => prev.map(n => ({ ...n, read: true })));
      await storageService.markAllNotificationsAsRead({
        recipientRole: 'customer',
        customerId: currentUser.customerId,
      });
      return;
    }
    await storageService.markAllNotificationsAsRead({ recipientRole: 'admin' });
    const updated = await storageService.getNotifications();
    setNotifications(updated);
  };

  const handleMarkSingleNotificationRead = async (id: string) => {
    setCustomerNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
    try {
      await storageService.markNotificationAsRead(id);
    } catch {
      // ignore transient error
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-[#F4F6FB] flex flex-col items-center justify-center p-4" dir="rtl">
        <div className="w-12 h-12 rounded-2xl bg-[#2596C4] animate-pulse flex items-center justify-center text-white font-bold text-sm mb-4 shadow-[0_8px_20px_rgba(37,150,196,0.28)]">
          دفتر
        </div>
        <p className="text-[#5B6B84] font-bold text-sm">{ar.common.loading}</p>
      </div>
    );
  }

  if (connectionError && !currentUser) {
    return (
      <div className="min-h-dvh bg-[#F4F6FB] flex items-center justify-center p-5" dir="rtl">
        <div className="surface-modal max-w-md w-full rounded-3xl p-7 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FCEEEF] text-[#C43D4B] flex items-center justify-center mb-4">
            <WifiOff className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-bold text-[#162033]">تعذر الاتصال بالخادم</h1>
          <p className="text-xs sm:text-sm text-[#5B6B84] mt-2 leading-relaxed">{connectionError}</p>
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              refreshAllData();
            }}
            className="mt-6 w-full h-11 rounded-2xl bg-[#2596C4] hover:bg-[#1E7FA7] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer select-none"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      </div>
    );
  }

  // 1. First Setup Screen (Shown ONLY when no admin exists / first run)
  if (!isSystemSetup) {
    return <FirstSetupScreen onSetupComplete={handleFirstSetupComplete} />;
  }

  // 2. If user is not logged in, show Login Modal
  if (!currentUser) {
    return (
      <LoginModal
        onLoginSuccess={handleLogin}
        onRecoverAdminWithGoogle={handleRecoverAdminWithGoogle}
        onResetAdminPasswordAfterGoogle={handleResetAdminPasswordAfterGoogle}
      />
    );
  }

  // Fallback if settings not yet loaded
  const currentSettings: AppSettings = settings || {
    businessName: 'المؤسسة التجارية',
    businessSubtitle: 'منظومة إدارة المبيعات والحسابات اليومية',
    phone: '',
    address: '',
    currency: 'ج.م',
    a5PrintHeader: 'كشف حساب معاملات معتمد - صادر من النظام المحاسبي',
    a5PrintFooter: 'ملاحظة: يعتبر هذا الكشف نهائياً ومعتمداً ما لم يرد اعتراض كتابي خلال 7 أيام من تاريخه. شاكرين حسن تعاونكم.',
    expenseCategories: ['نقل ومشال', 'إكراميات وضيافة', 'كهرباء ومياه وغاز', 'إيجار مقر ومخزن', 'صيانة ووقود سيارات'],
  };

  // Logged-in Customer View: Strictly read-only portal for their own account
  const customerRecord = currentUser.role === 'customer'
    ? customers.find(c => c.id === currentUser.customerId)
    : null;

  return (
    <AppShell
      currentUser={currentUser}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      businessName={currentSettings.businessName}
      onLogout={handleLogout}
      onChangePasswordClick={() => setChangePasswordModalOpen(true)}
      onAuditLogClick={() => setAuditModalOpen(true)}
      notifications={currentUser.role === 'customer' ? customerNotifications : notifications}
      onMarkNotificationsRead={handleMarkNotificationsRead}
      onMarkSingleNotificationRead={handleMarkSingleNotificationRead}
      onViewAllNotifications={
        currentUser.role === 'customer'
          ? () => setCustomerNotifTabSignal(s => s + 1)
          : undefined
      }
      todayCashDrawer={selectedDateClosing.cashInDrawer}
      currency={currentSettings.currency}
      selectedDate={selectedDate}
      onQuickAddOperation={handleQuickAddOperation}
    >
      <Suspense fallback={<ViewFallback />}>
        {currentUser.role === 'customer' ? (
          customerRecord ? (
            <CustomerPortalView
              currentUser={currentUser}
              customer={customerRecord}
              operations={operations}
              collections={collections}
              notifications={customerNotifications}
              openNotificationsSignal={customerNotifTabSignal}
              onMarkNotificationRead={handleMarkSingleNotificationRead}
              onMarkAllNotificationsRead={handleMarkNotificationsRead}
              settings={currentSettings}
              currency={currentSettings.currency}
            />
          ) : (
            <div className="surface-card p-8 text-center text-[#5B6B84] text-sm font-semibold">
              لم يتم العثور على سجل العميل المرتبط بهذا الحساب أو تم حذفه.
            </div>
          )
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                operations={operations}
                collections={collections}
                expenses={expenses}
                invoices={invoices}
                customers={customers}
                closing={selectedDateClosing}
                currency={currentSettings.currency}
                businessName={currentSettings.businessName}
                onNavigate={setActiveTab}
                onQuickAddOperation={handleQuickAddOperation}
              />
            )}

            {activeTab === 'operations' && (
              <DailyOperationsSheet
                operations={operations.filter(o => o.date === selectedDate)}
                allOperations={operations}
                collections={collections}
                customers={customers}
                currentUser={currentUser}
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                isDayClosed={isDayClosed}
                currency={currentSettings.currency}
                settings={currentSettings}
                autoOpenAdd={quickAddOperationTrigger}
                onAutoOpenHandled={() => setQuickAddOperationTrigger(false)}
                onSaveOperation={handleSaveOperation}
                onSaveOperationsBatch={handleSaveOperationsBatch}
                onDeleteOperation={handleDeleteOperation}
                onAddNewCustomerQuick={handleQuickAddCustomer}
              />
            )}

            {activeTab === 'collections' && (
              <CollectionsView
                collections={collections}
                customers={customers}
                currentUser={currentUser}
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                currency={currentSettings.currency}
                businessName={currentSettings.businessName}
                onSaveCollection={handleSaveCollection}
                onDeleteCollection={handleDeleteCollection}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesView
                mode="expenses"
                expenses={expenses}
                invoices={invoices}
                currentUser={currentUser}
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                currency={currentSettings.currency}
                expenseCategories={currentSettings.expenseCategories}
                onSaveExpense={handleSaveExpense}
                onDeleteExpense={handleDeleteExpense}
                onSaveInvoice={handleSaveInvoice}
                onDeleteInvoice={handleDeleteInvoice}
              />
            )}

            {activeTab === 'invoices' && (
              <ExpensesView
                mode="invoices"
                expenses={expenses}
                invoices={invoices}
                currentUser={currentUser}
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                currency={currentSettings.currency}
                expenseCategories={currentSettings.expenseCategories}
                onSaveExpense={handleSaveExpense}
                onDeleteExpense={handleDeleteExpense}
                onSaveInvoice={handleSaveInvoice}
                onDeleteInvoice={handleDeleteInvoice}
              />
            )}

            {(activeTab === 'reports' || activeTab === 'closing') && (
              <DailyClosingView
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                operations={operations}
                collections={collections}
                expenses={expenses}
                invoices={invoices}
                closing={selectedDateClosing}
                currentUser={currentUser}
                currency={currentSettings.currency}
                businessName={currentSettings.businessName}
                onToggleDayClosing={handleToggleDayClosing}
              />
            )}

            {activeTab === 'customers' && (
              <CustomersView
                customers={customers}
                operations={operations}
                collections={collections}
                users={users}
                currentUser={currentUser}
                settings={currentSettings}
                currency={currentSettings.currency}
                onSaveCustomer={handleSaveCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onSaveCustomerCredentials={handleSaveCustomerCredentials}
                onToggleStatus={handleToggleCustomerStatus}
                onResetPassword={handleResetCustomerPassword}
                onImportBatch={handleBatchImportCustomers}
              />
            )}

            {activeTab === 'settings' && (
              <BackupSettingsView
                settings={currentSettings}
                currentUser={currentUser}
                operations={operations}
                customers={customers}
                collections={collections}
                expenses={expenses}
                invoices={invoices}
                closings={closings}
                onSaveSettings={handleSaveSettings}
                onExportAllJson={() => storageService.exportAllData()}
                onImportAllJson={handleImportJson}
                onResetDemo={handleClearAllData}
                onUpdateRecoveryEmail={handleUpdateAdminRecoveryEmail}
                onLinkGoogleAccount={handleLinkGoogleAccount}
              />
            )}
          </>
        )}

        {/* Mandatory Password Change Modal */}
        {(currentUser.mustChangePassword || changePasswordModalOpen) && (
          <ChangePasswordModal
            mustChange={currentUser.mustChangePassword ?? false}
            onPasswordChange={handlePasswordChange}
            onClose={() => setChangePasswordModalOpen(false)}
          />
        )}

        {/* Audit Log Modal */}
        {auditModalOpen && (
          <AuditLogModal
            logs={auditLogs}
            onClose={() => setAuditModalOpen(false)}
          />
        )}
      </Suspense>
    </AppShell>
  );
}
