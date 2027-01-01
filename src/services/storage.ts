import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  limit,
  orderBy,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase.ts';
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
} from '../types/index.ts';
import { calculateCustomerBalance, calculateDailyClosing } from '../utils/calculations.ts';
import {
  buildBatchOperationsNotificationPayloads,
  buildCollectionNotificationPayload,
  buildOperationNotificationPayload,
  isAdminNotification,
  isCustomerNotification,
  sortNotificationsDesc,
} from '../utils/notifications.ts';

/**
 * Storage Service Abstraction Layer
 * Backed by Cloud Firestore for real-time cross-device persistence.
 * Clean, production-ready, zero-mock data.
 */
export interface IStorageService {
  // System Setup
  isSystemSetup(): Promise<boolean>;
  setupSystem(businessName: string, adminUsername: string, passwordHash: string, salt: string): Promise<User>;

  // Users & Auth
  getUsers(): Promise<User[]>;
  getUserByUsername(username: string): Promise<User | null>;
  getUserById(id: string): Promise<User | null>;
  getPrimaryAdmin(): Promise<User | null>;
  saveUser(user: User): Promise<void>;
  deleteUser(id: string): Promise<void>;
  resetAdminPasswordByGoogle(adminId: string, passwordHash: string, salt: string, verifiedEmail: string): Promise<User>;
  updateAdminRecoveryEmail(adminId: string, recoveryEmail: string): Promise<User>;

  // Customers
  getCustomers(): Promise<Customer[]>;
  getCustomerById(id: string): Promise<Customer | null>;
  saveCustomer(customer: Customer, userId: string, userName: string): Promise<void>;
  saveCustomersBatch(newCustomers: Customer[], newUsers: User[], userId: string, userName: string): Promise<{ added: number; skipped: number }>;
  toggleCustomerStatus(customerId: string, status: CustomerStatus, userId: string, userName: string): Promise<void>;
  resetCustomerPassword(customerId: string, passwordHash: string, salt: string, plainPasswordPreview: string, userId: string, userName: string): Promise<void>;
  deleteCustomer(id: string, userId: string, userName: string): Promise<void>;

  // Operations
  getOperations(date?: string): Promise<Operation[]>;
  saveOperation(operation: Operation, userId: string, userName: string, currency?: string): Promise<void>;
  saveOperationsBatch(
    newOperations: Operation[],
    newCustomers: Customer[],
    userId: string,
    userName: string,
    currency?: string
  ): Promise<{ addedOperations: number; addedCustomers: number }>;
  deleteOperation(id: string, userId: string, userName: string): Promise<void>;

  // Collections
  getCollections(date?: string): Promise<Collection[]>;
  saveCollection(collection: Collection, userId: string, userName: string, currency?: string): Promise<void>;
  deleteCollection(id: string, userId: string, userName: string): Promise<void>;

  // Expenses & Supplier Invoices
  getExpenses(date?: string): Promise<Expense[]>;
  saveExpense(expense: Expense, userId: string, userName: string): Promise<void>;
  deleteExpense(id: string, userId: string, userName: string): Promise<void>;

  getInvoices(date?: string): Promise<SupplierInvoice[]>;
  saveInvoice(invoice: SupplierInvoice, userId: string, userName: string): Promise<void>;
  deleteInvoice(id: string, userId: string, userName: string): Promise<void>;

  // Daily Closing
  getDailyClosing(date: string): Promise<DailyClosing | null>;
  getAllClosings(): Promise<DailyClosing[]>;
  saveDailyClosing(closing: DailyClosing, userId: string, userName: string): Promise<void>;

  // Audit Logs
  getAuditLogs(): Promise<AuditLog[]>;
  addAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void>;

  // Notifications
  getNotifications(): Promise<LoginNotification[]>;
  getCustomerNotifications(customerId: string): Promise<AppNotification[]>;
  subscribeCustomerNotifications(
    customerId: string,
    onUpdate: (notifications: AppNotification[]) => void,
    onError?: (error: unknown) => void
  ): () => void;
  addNotification(notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>): Promise<void>;
  markNotificationAsRead(id: string): Promise<void>;
  markAllNotificationsAsRead(scope?: { recipientRole?: 'admin' | 'customer'; customerId?: string }): Promise<void>;

  // App Settings
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings, userId: string, userName: string): Promise<void>;

  // Backup & Restore
  exportAllData(): Promise<any>;
  importAllData(data: any, userId: string, userName: string): Promise<void>;
  clearAllData(userId: string, userName: string): Promise<void>;
}

const COLLECTIONS = {
  META: 'meta',
  SETTINGS: 'settings',
  USERS: 'users',
  CUSTOMERS: 'customers',
  OPERATIONS: 'operations',
  COLLECTIONS: 'collections',
  EXPENSES: 'expenses',
  INVOICES: 'invoices',
  CLOSINGS: 'closings',
  AUDIT: 'auditLogs',
  NOTIFICATIONS: 'notifications',
} as const;

const LOCAL_KEYS = {
  LAST_BACKUP: 'app_ledger_last_backup_timestamp',
};

const DEFAULT_SETTINGS: AppSettings = {
  businessName: '',
  businessSubtitle: 'منظومة إدارة المبيعات والحسابات اليومية',
  phone: '',
  address: '',
  currency: 'ج.م',
  a5PrintHeader: 'كشف حساب معاملات معتمد - صادر من النظام المحاسبي',
  a5PrintFooter: 'ملاحظة: يعتبر هذا الكشف نهائياً ومعتمداً ما لم يرد اعتراض كتابي خلال 7 أيام من تاريخه. شاكرين حسن تعاونكم.',
  expenseCategories: [
    'نقل ومشال',
    'إكراميات وضيافة',
    'كهرباء ومياه وغاز',
    'إيجار مقر ومخزن',
    'صيانة ووقود سيارات',
    'رواتب ويوميات عمالة',
    'أدوات مكتبية ونثريات',
  ],
};

function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

function truncateStr(val: string | undefined, maxLen = 7800): string | undefined {
  if (val === undefined) return undefined;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function normalizeSettingsForDb(settings: AppSettings): Record<string, any> {
  const normalized: Record<string, any> = {
    businessName: (settings.businessName || '').slice(0, 160),
    businessSubtitle: (settings.businessSubtitle || '').slice(0, 240),
    phone: (settings.phone || '').slice(0, 60),
    address: (settings.address || '').slice(0, 240),
    currency: (settings.currency || 'ج.م').slice(0, 20),
    a5PrintHeader: (settings.a5PrintHeader || '').slice(0, 400),
    a5PrintFooter: (settings.a5PrintFooter || '').slice(0, 600),
    expenseCategories: Array.isArray(settings.expenseCategories)
      ? settings.expenseCategories.slice(0, 50).map(c => String(c).slice(0, 120))
      : DEFAULT_SETTINGS.expenseCategories,
  };
  if (settings.logoUrl && settings.logoUrl.length <= 500) {
    normalized.logoUrl = settings.logoUrl;
  }
  return normalized;
}

function buildCustomerUserPayload(customer: Customer): User | null {
  const cleanUsername = customer.username?.trim().toLowerCase();
  if (!cleanUsername || !customer.passwordHash || !customer.salt) {
    return null;
  }
  const safeCustId = sanitizeId(customer.id, 'cust');
  return {
    id: `usr_c_${safeCustId}`,
    username: cleanUsername.slice(0, 80),
    passwordHash: customer.passwordHash,
    salt: customer.salt,
    role: 'customer',
    customerId: safeCustId,
    name: (customer.name || cleanUsername).slice(0, 160),
    createdAt: customer.createdAt || new Date().toISOString(),
    mustChangePassword: false,
    status: customer.status || 'active',
  };
}

function normalizeCustomerForDb(customer: Customer): Record<string, any> {
  const safeId = sanitizeId(customer.id, 'cust');
  const cleanUsername = customer.username ? customer.username.trim().toLowerCase().slice(0, 80) : undefined;
  return stripUndefined({
    id: safeId,
    name: (customer.name || '').trim().slice(0, 160),
    phone: (customer.phone || '').slice(0, 40),
    address: (customer.address || '').slice(0, 240),
    initialBalance: Number(customer.initialBalance) || 0,
    currentBalance: Number(customer.currentBalance) || 0,
    notes: (customer.notes || '').slice(0, 1000),
    createdAt: customer.createdAt || new Date().toISOString(),
    updatedAt: customer.updatedAt || new Date().toISOString(),
    hasLoginAccount: Boolean(customer.hasLoginAccount && cleanUsername && customer.passwordHash && customer.salt),
    username: cleanUsername,
    passwordHash: customer.passwordHash,
    salt: customer.salt,
    status: customer.status === 'suspended' ? 'suspended' : 'active',
    plainPasswordPreview: customer.plainPasswordPreview
      ? String(customer.plainPasswordPreview).slice(0, 128)
      : undefined,
  });
}

function normalizeUserForDb(user: User): Record<string, any> {
  const safeId = sanitizeId(user.id, 'usr');
  return stripUndefined({
    id: safeId,
    username: (user.username || '').trim().toLowerCase().slice(0, 80),
    passwordHash: user.passwordHash,
    salt: user.salt,
    role: user.role === 'admin' ? 'admin' : 'customer',
    customerId: user.customerId ? sanitizeId(user.customerId, 'cust') : undefined,
    name: (user.name || user.username || '').slice(0, 160),
    createdAt: user.createdAt || new Date().toISOString(),
    lastLoginAt: user.lastLoginAt,
    mustChangePassword: Boolean(user.mustChangePassword),
    status: user.status === 'suspended' ? 'suspended' : 'active',
    recoveryEmail: user.recoveryEmail
      ? user.recoveryEmail.trim().toLowerCase().slice(0, 160)
      : undefined,
  });
}

function buildNotificationDoc(
  notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>,
  prefix = 'notif'
): { id: string; data: Record<string, any> } {
  const id = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const validKinds = ['customer_login', 'operation_added', 'operations_batch_added', 'collection_added'];
  const data = stripUndefined({
    id,
    customerId: notif.customerId ? sanitizeId(notif.customerId, 'cust') : undefined,
    userName: String(notif.userName || '').slice(0, 160),
    userRole: notif.userRole === 'admin' ? 'admin' : 'customer',
    recipientRole: notif.recipientRole === 'customer' ? 'customer' : notif.recipientRole === 'admin' ? 'admin' : undefined,
    kind: notif.kind && validKinds.includes(notif.kind) ? notif.kind : undefined,
    title: notif.title ? String(notif.title).slice(0, 160) : undefined,
    message: notif.message ? String(notif.message).slice(0, 600) : undefined,
    amount: typeof notif.amount === 'number' && Number.isFinite(notif.amount) ? Math.max(0, notif.amount) : undefined,
    referenceId: notif.referenceId ? String(notif.referenceId).slice(0, 128) : undefined,
    timestamp: new Date().toISOString(),
    read: false,
    ipOrDevice: notif.ipOrDevice ? String(notif.ipOrDevice).slice(0, 200) : undefined,
  });
  return { id, data };
}

function safeSetLocal(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors in strict in-app browsers
  }
}

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  chunkSize = 350
): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + chunkSize);
    slice.forEach(apply => apply(batch));
    await batch.commit();
  }
}

class FirestoreStorageService implements IStorageService {
  // --- SYSTEM SETUP ---
  public async isSystemSetup(): Promise<boolean> {
    try {
      const metaSnap = await getDoc(doc(db, COLLECTIONS.META, 'setup'));
      if (metaSnap.exists()) {
        const data = metaSnap.data();
        if (data?.isSetup === true) return true;
      }

      // Fallback check: does any admin user exist?
      const q = query(
        collection(db, COLLECTIONS.USERS),
        where('role', '==', 'admin'),
        limit(1)
      );
      const adminSnap = await getDocs(q);
      return !adminSnap.empty;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.META}/setup`);
    }
  }

  public async setupSystem(
    businessName: string,
    adminUsername: string,
    passwordHash: string,
    salt: string
  ): Promise<User> {
    const cleanUser = adminUsername.trim().toLowerCase().slice(0, 80);
    const now = new Date().toISOString();
    const adminUser: User = {
      id: `admin_${Date.now()}`,
      username: cleanUser,
      passwordHash,
      salt,
      role: 'admin',
      name: 'المدير العام',
      createdAt: now,
      mustChangePassword: false,
      status: 'active',
    };

    const newSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      businessName: (businessName.trim() || 'المؤسسة التجارية').slice(0, 160),
    };

    const auditEntry: AuditLog = {
      id: `aud_setup_${Date.now()}`,
      timestamp: now,
      userId: adminUser.id,
      userName: adminUser.name,
      action: 'create',
      entityType: 'settings',
      entityId: 'initial_setup',
      details: `تهيئة النظام لأول مرة للمنشأة: ${newSettings.businessName}، وبدء العمل بنجاح.`.slice(0, 1000),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, COLLECTIONS.META, 'setup'), {
        isSetup: true,
        businessName: newSettings.businessName,
        createdAt: now,
      });
      batch.set(doc(db, COLLECTIONS.SETTINGS, 'app'), normalizeSettingsForDb(newSettings));
      batch.set(doc(db, COLLECTIONS.USERS, adminUser.id), normalizeUserForDb(adminUser));
      batch.set(doc(db, COLLECTIONS.AUDIT, auditEntry.id), stripUndefined(auditEntry));
      await batch.commit();
      return adminUser;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.META}/setup`);
    }
  }

  // --- USERS ---
  public async getUsers(): Promise<User[]> {
    try {
      const q = query(collection(db, COLLECTIONS.USERS), limit(500));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as User);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.USERS);
    }
  }

  public async getUserByUsername(username: string): Promise<User | null> {
    const clean = username.trim().toLowerCase();
    if (!clean) return null;

    try {
      // 1. Primary lookup in /users
      const userQuery = query(
        collection(db, COLLECTIONS.USERS),
        where('username', '==', clean),
        limit(1)
      );
      const userSnap = await getDocs(userQuery);
      if (!userSnap.empty) {
        return userSnap.docs[0].data() as User;
      }

      // 2. Fallback lookup in /customers and auto-sync missing /users doc
      const custQuery = query(
        collection(db, COLLECTIONS.CUSTOMERS),
        where('username', '==', clean),
        limit(1)
      );
      const custSnap = await getDocs(custQuery);
      if (!custSnap.empty) {
        const cust = custSnap.docs[0].data() as Customer;
        const syncedUser = buildCustomerUserPayload(cust);
        if (syncedUser) {
          await setDoc(doc(db, COLLECTIONS.USERS, syncedUser.id), normalizeUserForDb(syncedUser));
          return syncedUser;
        }
      }

      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.USERS);
    }
  }

  public async getUserById(id: string): Promise<User | null> {
    try {
      const safeId = sanitizeId(id, 'usr');
      const snap = await getDoc(doc(db, COLLECTIONS.USERS, safeId));
      return snap.exists() ? (snap.data() as User) : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.USERS}/${id}`);
    }
  }

  public async getPrimaryAdmin(): Promise<User | null> {
    try {
      const q = query(
        collection(db, COLLECTIONS.USERS),
        where('role', '==', 'admin'),
        limit(1)
      );
      const snap = await getDocs(q);
      if (snap.empty) return null;
      return snap.docs[0].data() as User;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.USERS);
    }
  }

  public async saveUser(user: User): Promise<void> {
    const normalized = normalizeUserForDb(user);
    try {
      await setDoc(doc(db, COLLECTIONS.USERS, normalized.id), normalized);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.USERS}/${normalized.id}`);
    }
  }

  public async deleteUser(id: string): Promise<void> {
    const safeId = sanitizeId(id, 'usr');
    try {
      await deleteDoc(doc(db, COLLECTIONS.USERS, safeId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.USERS}/${safeId}`);
    }
  }

  public async resetAdminPasswordByGoogle(
    adminId: string,
    passwordHash: string,
    salt: string,
    verifiedEmail: string
  ): Promise<User> {
    const safeId = sanitizeId(adminId, 'admin');
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.USERS, safeId));
      if (!snap.exists()) {
        throw new Error('لم يتم العثور على حساب مدير الموقع.');
      }
      const existing = snap.data() as User;
      if (existing.role !== 'admin') {
        throw new Error('الحساب المحدد ليس حساب مدير موقع.');
      }
      const updated: User = {
        ...existing,
        passwordHash,
        salt,
        mustChangePassword: false,
        recoveryEmail: verifiedEmail.trim().toLowerCase().slice(0, 160),
      };
      const normalized = normalizeUserForDb(updated);
      const now = new Date().toISOString();
      const auditEntry: AuditLog = {
        id: `aud_rec_${Date.now()}`,
        timestamp: now,
        userId: safeId,
        userName: updated.name || 'المدير العام',
        action: 'password_change',
        entityType: 'user',
        entityId: safeId,
        details: `إعادة تعيين كلمة مرور المدير عبر حساب Google الموثق (${updated.recoveryEmail})`.slice(0, 1000),
      };
      const batch = writeBatch(db);
      batch.set(doc(db, COLLECTIONS.USERS, safeId), normalized);
      batch.set(doc(db, COLLECTIONS.AUDIT, auditEntry.id), stripUndefined(auditEntry));
      await batch.commit();
      return updated;
    } catch (error) {
      if (error instanceof Error && (error.message.includes('لم يتم العثور') || error.message.includes('ليس حساب'))) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.USERS}/${safeId}`);
    }
  }

  public async updateAdminRecoveryEmail(adminId: string, recoveryEmail: string): Promise<User> {
    const safeId = sanitizeId(adminId, 'admin');
    const cleanEmail = recoveryEmail.trim().toLowerCase().slice(0, 160);
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.USERS, safeId));
      if (!snap.exists()) {
        throw new Error('لم يتم العثور على حساب مدير الموقع.');
      }
      const existing = snap.data() as User;
      const updated: User = {
        ...existing,
        recoveryEmail: cleanEmail || undefined,
      };
      const normalized = normalizeUserForDb(updated);
      const now = new Date().toISOString();
      const auditEntry: AuditLog = {
        id: `aud_recemail_${Date.now()}`,
        timestamp: now,
        userId: safeId,
        userName: updated.name || 'المدير العام',
        action: 'update',
        entityType: 'user',
        entityId: safeId,
        details: cleanEmail
          ? `تحديث بريد Google لاستعادة كلمة مرور المدير إلى: ${cleanEmail}`.slice(0, 1000)
          : 'إلغاء ربط بريد Google لاستعادة كلمة المرور',
      };
      const batch = writeBatch(db);
      batch.set(doc(db, COLLECTIONS.USERS, safeId), normalized);
      batch.set(doc(db, COLLECTIONS.AUDIT, auditEntry.id), stripUndefined(auditEntry));
      await batch.commit();
      return updated;
    } catch (error) {
      if (error instanceof Error && error.message.includes('لم يتم العثور')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.USERS}/${safeId}`);
    }
  }

  // --- CUSTOMERS ---
  public async getCustomers(): Promise<Customer[]> {
    try {
      const [custSnap, operations, collections] = await Promise.all([
        getDocs(query(collection(db, COLLECTIONS.CUSTOMERS), limit(500))),
        this.getOperations(),
        this.getCollections(),
      ]);

      return custSnap.docs.map(d => {
        const c = d.data() as Customer;
        const calculated = calculateCustomerBalance(c, operations, collections);
        return {
          ...c,
          status: c.status || 'active',
          currentBalance: calculated,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.CUSTOMERS);
    }
  }

  public async getCustomerById(id: string): Promise<Customer | null> {
    try {
      const safeId = sanitizeId(id, 'cust');
      const snap = await getDoc(doc(db, COLLECTIONS.CUSTOMERS, safeId));
      if (!snap.exists()) return null;
      const c = snap.data() as Customer;
      return {
        ...c,
        status: c.status || 'active',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.CUSTOMERS}/${id}`);
    }
  }

  public async saveCustomer(customer: Customer, userId: string, userName: string): Promise<void> {
    const safeCust = normalizeCustomerForDb(customer);
    const custRef = doc(db, COLLECTIONS.CUSTOMERS, safeCust.id);
    const custSnap = await getDoc(custRef).catch(() => null);
    const isNew = !custSnap || !custSnap.exists();
    const oldVal = !isNew ? truncateStr(JSON.stringify(custSnap.data())) : undefined;

    try {
      const batch = writeBatch(db);
      batch.set(custRef, safeCust);

      // Atomically keep linked customer User login account in sync
      const userPayload = buildCustomerUserPayload(safeCust as Customer);
      if (userPayload) {
        batch.set(doc(db, COLLECTIONS.USERS, userPayload.id), normalizeUserForDb(userPayload));
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.CUSTOMERS}/${safeCust.id}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'customer',
      entityId: safeCust.id,
      details: `${isNew ? 'إضافة عميل جديد' : 'تعديل بيانات عميل'}: ${safeCust.name}`.slice(0, 1000),
      oldValue: oldVal,
      newValue: truncateStr(JSON.stringify(safeCust)),
    });
  }

  public async saveCustomersBatch(
    newCustomers: Customer[],
    newUsers: User[],
    userId: string,
    userName: string
  ): Promise<{ added: number; skipped: number }> {
    try {
      const [custSnap, userSnap] = await Promise.all([
        getDocs(query(collection(db, COLLECTIONS.CUSTOMERS), limit(500))),
        getDocs(query(collection(db, COLLECTIONS.USERS), limit(500))),
      ]);

      const existingNames = new Set(
        custSnap.docs.map(d => String(d.data().name || '').trim().toLowerCase())
      );
      const existingUsernames = new Set(
        userSnap.docs.map(d => String(d.data().username || '').trim().toLowerCase())
      );

      const writeOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      let added = 0;
      let skipped = 0;

      for (const cust of newCustomers) {
        const normName = cust.name.trim().toLowerCase();
        if (existingNames.has(normName)) {
          skipped++;
          continue;
        }
        existingNames.add(normName);

        const safeCust = normalizeCustomerForDb(cust);
        const custId = safeCust.id;

        const matchingUser = newUsers.find(u => u.customerId === cust.id);
        let finalUser: Record<string, any> | null = null;

        if (matchingUser) {
          const cleanUser = matchingUser.username.trim().toLowerCase();
          if (!existingUsernames.has(cleanUser)) {
            existingUsernames.add(cleanUser);
            safeCust.username = cleanUser;
            safeCust.passwordHash = matchingUser.passwordHash;
            safeCust.salt = matchingUser.salt;
            safeCust.hasLoginAccount = true;
            finalUser = normalizeUserForDb({
              ...matchingUser,
              id: `usr_c_${custId}`,
              customerId: custId,
              username: cleanUser,
              name: safeCust.name,
              role: 'customer',
              status: safeCust.status,
            });
          }
        } else {
          const built = buildCustomerUserPayload(safeCust as Customer);
          if (built && !existingUsernames.has(built.username)) {
            existingUsernames.add(built.username);
            finalUser = normalizeUserForDb(built);
          }
        }

        writeOps.push(batch => {
          batch.set(doc(db, COLLECTIONS.CUSTOMERS, custId), safeCust);
          if (finalUser) {
            batch.set(doc(db, COLLECTIONS.USERS, finalUser.id), finalUser);
          }
        });
        added++;
      }

      // Max 500 ops per batch; 170 pairs = 340 writes safely under limit
      await commitInChunks(writeOps, 170);

      await this.safeAddAuditLog({
        userId,
        userName,
        action: 'create',
        entityType: 'customer',
        entityId: `bulk_import_${Date.now()}`,
        details: `استيراد جماعي للعملاء: تم إضافة ${added} عميل جديد، وتخطي ${skipped} مكرر.`,
      });

      return { added, skipped };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.CUSTOMERS);
    }
  }

  public async toggleCustomerStatus(
    customerId: string,
    status: CustomerStatus,
    userId: string,
    userName: string
  ): Promise<void> {
    const safeCustId = sanitizeId(customerId, 'cust');
    const custRef = doc(db, COLLECTIONS.CUSTOMERS, safeCustId);
    const snap = await getDoc(custRef);
    if (!snap.exists()) return;

    const target = snap.data() as Customer;
    const updatedCustomer = normalizeCustomerForDb({
      ...target,
      id: safeCustId,
      status,
      updatedAt: new Date().toISOString(),
    });

    try {
      const batch = writeBatch(db);
      batch.set(custRef, updatedCustomer);

      const userQuery = query(
        collection(db, COLLECTIONS.USERS),
        where('customerId', '==', safeCustId),
        limit(5)
      );
      const userSnap = await getDocs(userQuery);
      userSnap.docs.forEach(uDoc => {
        const u = uDoc.data() as User;
        batch.set(uDoc.ref, normalizeUserForDb({ ...u, status }));
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.CUSTOMERS}/${safeCustId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'update',
      entityType: 'customer',
      entityId: safeCustId,
      details: `تعديل حالة العميل ${target.name} إلى: ${status === 'active' ? 'نشط' : 'موقوف'}`.slice(0, 1000),
    });
  }

  public async resetCustomerPassword(
    customerId: string,
    passwordHash: string,
    salt: string,
    plainPasswordPreview: string,
    userId: string,
    userName: string
  ): Promise<void> {
    const safeCustId = sanitizeId(customerId, 'cust');
    const custRef = doc(db, COLLECTIONS.CUSTOMERS, safeCustId);
    const snap = await getDoc(custRef);
    if (!snap.exists()) return;

    const targetCust = snap.data() as Customer;
    const updatedCust = normalizeCustomerForDb({
      ...targetCust,
      id: safeCustId,
      plainPasswordPreview,
      passwordHash,
      salt,
      hasLoginAccount: true,
      updatedAt: new Date().toISOString(),
    });

    const userIdDoc = `usr_c_${safeCustId}`;
    const userPayload: User = {
      id: userIdDoc,
      username: (updatedCust.username || `user_${safeCustId}`).trim().toLowerCase().slice(0, 80),
      passwordHash,
      salt,
      role: 'customer',
      customerId: safeCustId,
      name: updatedCust.name,
      createdAt: targetCust.createdAt || new Date().toISOString(),
      mustChangePassword: false,
      status: updatedCust.status,
    };

    try {
      const batch = writeBatch(db);
      batch.set(custRef, updatedCust);
      batch.set(doc(db, COLLECTIONS.USERS, userIdDoc), normalizeUserForDb(userPayload));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.CUSTOMERS}/${safeCustId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'password_change',
      entityType: 'customer',
      entityId: safeCustId,
      details: `إعادة تعيين وتوليد كلمة مرور جديدة لحساب العميل: ${updatedCust.name}`.slice(0, 1000),
    });
  }

  public async deleteCustomer(id: string, userId: string, userName: string): Promise<void> {
    const safeCustId = sanitizeId(id, 'cust');
    const custRef = doc(db, COLLECTIONS.CUSTOMERS, safeCustId);
    const snap = await getDoc(custRef);
    if (!snap.exists()) return;
    const target = snap.data() as Customer;

    try {
      const batch = writeBatch(db);
      batch.delete(custRef);

      const userQuery = query(
        collection(db, COLLECTIONS.USERS),
        where('customerId', '==', safeCustId),
        limit(5)
      );
      const userSnap = await getDocs(userQuery);
      userSnap.docs.forEach(uDoc => batch.delete(uDoc.ref));

      // Also clean deterministic user ID if different
      batch.delete(doc(db, COLLECTIONS.USERS, `usr_c_${safeCustId}`));

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.CUSTOMERS}/${safeCustId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'customer',
      entityId: safeCustId,
      details: `حذف العميل: ${target.name}`.slice(0, 1000),
      oldValue: truncateStr(JSON.stringify(target)),
    });
  }

  // --- OPERATIONS ---
  public async getOperations(date?: string): Promise<Operation[]> {
    try {
      const q = date
        ? query(collection(db, COLLECTIONS.OPERATIONS), where('date', '==', date), limit(1000))
        : query(collection(db, COLLECTIONS.OPERATIONS), limit(2000));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as Operation);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.OPERATIONS);
    }
  }

  public async saveOperation(
    operation: Operation,
    userId: string,
    userName: string,
    currency = 'ج.م'
  ): Promise<void> {
    const safeId = sanitizeId(operation.id, 'op');
    const payload = stripUndefined({
      ...operation,
      id: safeId,
      rowNumber: Number(operation.rowNumber) || 0,
      cartVehicle: String(operation.cartVehicle || '').slice(0, 80),
      customerId: sanitizeId(operation.customerId, 'cust'),
      customerName: String(operation.customerName || '').slice(0, 160),
      description: String(operation.description || '').slice(0, 300),
      notes: operation.notes ? String(operation.notes).slice(0, 500) : undefined,
      quantity: Math.max(0, Number(operation.quantity) || 0),
      price: Math.max(0, Number(operation.price) || 0),
      total: Math.max(0, Number(operation.total) || 0),
      type: operation.type === 'cash' ? 'cash' : 'credit',
      date: String(operation.date || '').slice(0, 20),
      time: String(operation.time || '').slice(0, 20),
      createdAt: operation.createdAt || new Date().toISOString(),
      createdByUserId: String(operation.createdByUserId || userId).slice(0, 128),
      createdByUserName: String(operation.createdByUserName || userName).slice(0, 160),
    });

    const ref = doc(db, COLLECTIONS.OPERATIONS, safeId);
    const prev = await getDoc(ref).catch(() => null);
    const isNew = !prev || !prev.exists();

    try {
      const batch = writeBatch(db);
      batch.set(ref, payload);
      if (isNew) {
        const notifPayload = buildOperationNotificationPayload(payload as Operation, currency);
        if (notifPayload) {
          const notifDoc = buildNotificationDoc(notifPayload, 'notif_c');
          batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifDoc.id), notifDoc.data);
        }
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.OPERATIONS}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'operation',
      entityId: safeId,
      details: `${isNew ? 'إضافة سطر بيع' : 'تعديل سطر بيع'}: عربية ${payload.cartVehicle} - ${payload.customerName} - الناتج ${payload.total}`.slice(0, 1000),
      oldValue: !isNew ? truncateStr(JSON.stringify(prev.data())) : undefined,
      newValue: truncateStr(JSON.stringify(payload)),
    });
  }

  public async saveOperationsBatch(
    newOperations: Operation[],
    newCustomers: Customer[],
    userId: string,
    userName: string,
    currency = 'ج.م'
  ): Promise<{ addedOperations: number; addedCustomers: number }> {
    const writeOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let addedCustomers = 0;
    let addedOperations = 0;
    const sanitizedOps: Operation[] = [];

    for (const cust of newCustomers) {
      const normalized = normalizeCustomerForDb(cust);
      writeOps.push(b => b.set(doc(db, COLLECTIONS.CUSTOMERS, normalized.id), normalized));
      addedCustomers++;
    }

    for (const op of newOperations) {
      const safeId = sanitizeId(op.id, 'op');
      const payload = stripUndefined({
        ...op,
        id: safeId,
        rowNumber: Number(op.rowNumber) || 0,
        cartVehicle: String(op.cartVehicle || '').slice(0, 80),
        customerId: sanitizeId(op.customerId, 'cust'),
        customerName: String(op.customerName || '').slice(0, 160),
        description: String(op.description || '').slice(0, 300),
        notes: op.notes ? String(op.notes).slice(0, 500) : undefined,
        quantity: Math.max(0, Number(op.quantity) || 0),
        price: Math.max(0, Number(op.price) || 0),
        total: Math.max(0, Number(op.total) || 0),
        type: op.type === 'cash' ? 'cash' : 'credit',
        date: String(op.date || '').slice(0, 20),
        time: String(op.time || '').slice(0, 20),
        createdAt: op.createdAt || new Date().toISOString(),
        createdByUserId: String(op.createdByUserId || userId).slice(0, 128),
        createdByUserName: String(op.createdByUserName || userName).slice(0, 160),
      });
      sanitizedOps.push(payload as Operation);
      writeOps.push(b => b.set(doc(db, COLLECTIONS.OPERATIONS, safeId), payload));
      addedOperations++;
    }

    // Group notifications: 1 summary notification per affected customer
    const notifPayloads = buildBatchOperationsNotificationPayloads(sanitizedOps, currency);
    for (const np of notifPayloads) {
      const notifDoc = buildNotificationDoc(np, 'notif_c');
      writeOps.push(b => b.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifDoc.id), notifDoc.data));
    }

    try {
      if (writeOps.length > 0) {
        await commitInChunks(writeOps, 300);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.OPERATIONS);
    }

    if (addedOperations > 0) {
      const batchTotal = newOperations.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      await this.safeAddAuditLog({
        userId,
        userName,
        action: 'create',
        entityType: 'operation',
        entityId: 'bulk_paste',
        details: `إضافة جماعية (لصق) لعدد ${addedOperations} عملية بيع بإجمالي ${Math.round(batchTotal * 100) / 100}${addedCustomers > 0 ? ` وإنشاء ${addedCustomers} عميل جديد` : ''}`.slice(0, 1000),
      });
    }

    return { addedOperations, addedCustomers };
  }

  public async deleteOperation(id: string, userId: string, userName: string): Promise<void> {
    const safeId = sanitizeId(id, 'op');
    const ref = doc(db, COLLECTIONS.OPERATIONS, safeId);
    const prev = await getDoc(ref);
    if (!prev.exists()) return;
    const target = prev.data() as Operation;

    try {
      await deleteDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.OPERATIONS}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'operation',
      entityId: safeId,
      details: `حذف سطر بيع: ${target.customerName} - ${target.description} (م ${target.rowNumber})`.slice(0, 1000),
      oldValue: truncateStr(JSON.stringify(target)),
    });
  }

  // --- COLLECTIONS ---
  public async getCollections(date?: string): Promise<Collection[]> {
    try {
      const q = date
        ? query(collection(db, COLLECTIONS.COLLECTIONS), where('date', '==', date), limit(1000))
        : query(collection(db, COLLECTIONS.COLLECTIONS), limit(2000));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as Collection);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.COLLECTIONS);
    }
  }

  public async saveCollection(
    col: Collection,
    userId: string,
    userName: string,
    currency = 'ج.م'
  ): Promise<void> {
    const safeId = sanitizeId(col.id, 'col');
    const payload = stripUndefined({
      ...col,
      id: safeId,
      customerId: sanitizeId(col.customerId, 'cust'),
      customerName: String(col.customerName || '').slice(0, 160),
      amount: Math.max(0, Number(col.amount) || 0),
      date: String(col.date || '').slice(0, 20),
      time: String(col.time || '').slice(0, 20),
      notes: col.notes ? String(col.notes).slice(0, 500) : undefined,
      receiptNumber: col.receiptNumber ? String(col.receiptNumber).slice(0, 80) : undefined,
      createdAt: col.createdAt || new Date().toISOString(),
      createdByUserId: String(col.createdByUserId || userId).slice(0, 128),
      createdByUserName: String(col.createdByUserName || userName).slice(0, 160),
    });

    const ref = doc(db, COLLECTIONS.COLLECTIONS, safeId);
    const prev = await getDoc(ref).catch(() => null);
    const isNew = !prev || !prev.exists();

    try {
      const batch = writeBatch(db);
      batch.set(ref, payload);
      if (isNew) {
        const notifPayload = buildCollectionNotificationPayload(payload as Collection, currency);
        if (notifPayload) {
          const notifDoc = buildNotificationDoc(notifPayload, 'notif_c');
          batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifDoc.id), notifDoc.data);
        }
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.COLLECTIONS}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'collection',
      entityId: safeId,
      details: `${isNew ? 'تسجيل تحصيل جديد' : 'تعديل تحصيل'}: العميل ${payload.customerName} - مبلغ ${payload.amount}`.slice(0, 1000),
      oldValue: !isNew ? truncateStr(JSON.stringify(prev.data())) : undefined,
      newValue: truncateStr(JSON.stringify(payload)),
    });
  }

  public async deleteCollection(id: string, userId: string, userName: string): Promise<void> {
    const safeId = sanitizeId(id, 'col');
    const ref = doc(db, COLLECTIONS.COLLECTIONS, safeId);
    const prev = await getDoc(ref);
    if (!prev.exists()) return;
    const target = prev.data() as Collection;

    try {
      await deleteDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.COLLECTIONS}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'collection',
      entityId: safeId,
      details: `حذف دفعة تحصيل: ${target.customerName} بمبلغ ${target.amount}`.slice(0, 1000),
      oldValue: truncateStr(JSON.stringify(target)),
    });
  }

  // --- EXPENSES ---
  public async getExpenses(date?: string): Promise<Expense[]> {
    try {
      const q = date
        ? query(collection(db, COLLECTIONS.EXPENSES), where('date', '==', date), limit(1000))
        : query(collection(db, COLLECTIONS.EXPENSES), limit(2000));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as Expense);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.EXPENSES);
    }
  }

  public async saveExpense(expense: Expense, userId: string, userName: string): Promise<void> {
    const safeId = sanitizeId(expense.id, 'exp');
    const payload = stripUndefined({
      ...expense,
      id: safeId,
      category: String(expense.category || '').slice(0, 120),
      amount: Math.max(0, Number(expense.amount) || 0),
      date: String(expense.date || '').slice(0, 20),
      notes: expense.notes ? String(expense.notes).slice(0, 500) : undefined,
      createdAt: expense.createdAt || new Date().toISOString(),
      createdByUserId: String(expense.createdByUserId || userId).slice(0, 128),
      createdByUserName: String(expense.createdByUserName || userName).slice(0, 160),
    });

    const ref = doc(db, COLLECTIONS.EXPENSES, safeId);
    const prev = await getDoc(ref).catch(() => null);
    const isNew = !prev || !prev.exists();

    try {
      await setDoc(ref, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.EXPENSES}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'expense',
      entityId: safeId,
      details: `${isNew ? 'تسجيل مصروف' : 'تعديل مصروف'}: ${payload.category} - مبلغ ${payload.amount}`.slice(0, 1000),
      oldValue: !isNew ? truncateStr(JSON.stringify(prev.data())) : undefined,
      newValue: truncateStr(JSON.stringify(payload)),
    });
  }

  public async deleteExpense(id: string, userId: string, userName: string): Promise<void> {
    const safeId = sanitizeId(id, 'exp');
    const ref = doc(db, COLLECTIONS.EXPENSES, safeId);
    const prev = await getDoc(ref);
    if (!prev.exists()) return;
    const target = prev.data() as Expense;

    try {
      await deleteDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.EXPENSES}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'expense',
      entityId: safeId,
      details: `حذف مصروف: ${target.category} بمبلغ ${target.amount}`.slice(0, 1000),
      oldValue: truncateStr(JSON.stringify(target)),
    });
  }

  // --- SUPPLIER INVOICES ---
  public async getInvoices(date?: string): Promise<SupplierInvoice[]> {
    try {
      const q = date
        ? query(collection(db, COLLECTIONS.INVOICES), where('date', '==', date), limit(1000))
        : query(collection(db, COLLECTIONS.INVOICES), limit(2000));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as SupplierInvoice);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.INVOICES);
    }
  }

  public async saveInvoice(invoice: SupplierInvoice, userId: string, userName: string): Promise<void> {
    const safeId = sanitizeId(invoice.id, 'inv');
    const payload = stripUndefined({
      ...invoice,
      id: safeId,
      supplierName: String(invoice.supplierName || '').slice(0, 160),
      invoiceNumber: invoice.invoiceNumber ? String(invoice.invoiceNumber).slice(0, 80) : undefined,
      amount: Math.max(0, Number(invoice.amount) || 0),
      paidAmount: Math.max(0, Number(invoice.paidAmount) || 0),
      date: String(invoice.date || '').slice(0, 20),
      notes: invoice.notes ? String(invoice.notes).slice(0, 500) : undefined,
      createdAt: invoice.createdAt || new Date().toISOString(),
      createdByUserId: String(invoice.createdByUserId || userId).slice(0, 128),
      createdByUserName: String(invoice.createdByUserName || userName).slice(0, 160),
    });

    const ref = doc(db, COLLECTIONS.INVOICES, safeId);
    const prev = await getDoc(ref).catch(() => null);
    const isNew = !prev || !prev.exists();

    try {
      await setDoc(ref, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.INVOICES}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'invoice',
      entityId: safeId,
      details: `${isNew ? 'تسجيل فاتورة مورد' : 'تعديل فاتورة مورد'}: ${payload.supplierName} - مدفوع ${payload.paidAmount}`.slice(0, 1000),
      oldValue: !isNew ? truncateStr(JSON.stringify(prev.data())) : undefined,
      newValue: truncateStr(JSON.stringify(payload)),
    });
  }

  public async deleteInvoice(id: string, userId: string, userName: string): Promise<void> {
    const safeId = sanitizeId(id, 'inv');
    const ref = doc(db, COLLECTIONS.INVOICES, safeId);
    const prev = await getDoc(ref);
    if (!prev.exists()) return;
    const target = prev.data() as SupplierInvoice;

    try {
      await deleteDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.INVOICES}/${safeId}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'invoice',
      entityId: safeId,
      details: `حذف فاتورة مورد: ${target.supplierName}`.slice(0, 1000),
      oldValue: truncateStr(JSON.stringify(target)),
    });
  }

  // --- DAILY CLOSING ---
  public async getAllClosings(): Promise<DailyClosing[]> {
    try {
      const q = query(collection(db, COLLECTIONS.CLOSINGS), limit(500));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as DailyClosing);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.CLOSINGS);
    }
  }

  public async getDailyClosing(date: string): Promise<DailyClosing | null> {
    try {
      const safeDate = sanitizeId(date, 'day');
      const snap = await getDoc(doc(db, COLLECTIONS.CLOSINGS, safeDate));
      if (snap.exists()) return snap.data() as DailyClosing;

      const [operations, collections, expenses, invoices] = await Promise.all([
        this.getOperations(),
        this.getCollections(),
        this.getExpenses(),
        this.getInvoices(),
      ]);

      return calculateDailyClosing(date, operations, collections, expenses, invoices);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.CLOSINGS}/${date}`);
    }
  }

  public async saveDailyClosing(closing: DailyClosing, userId: string, userName: string): Promise<void> {
    const safeDate = sanitizeId(closing.date, 'day');
    const payload = stripUndefined({
      ...closing,
      date: String(closing.date || safeDate).slice(0, 20),
      isClosed: Boolean(closing.isClosed),
      totalSales: Number(closing.totalSales) || 0,
      cashSales: Number(closing.cashSales) || 0,
      creditSales: Number(closing.creditSales) || 0,
      totalCollections: Number(closing.totalCollections) || 0,
      totalExpenses: Number(closing.totalExpenses) || 0,
      totalInvoices: Number(closing.totalInvoices) || 0,
      dailyNetResult: Number(closing.dailyNetResult) || 0,
      cashInDrawer: Number(closing.cashInDrawer) || 0,
      outstandingCredit: Number(closing.outstandingCredit) || 0,
      notes: closing.notes ? String(closing.notes).slice(0, 1000) : undefined,
    });

    try {
      await setDoc(doc(db, COLLECTIONS.CLOSINGS, safeDate), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.CLOSINGS}/${safeDate}`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: closing.isClosed ? 'close_day' : 'reopen_day',
      entityType: 'closing',
      entityId: safeDate,
      details: (closing.isClosed
        ? `إقفال حسابات يومية تاريخ: ${closing.date} (صافي: ${closing.dailyNetResult} / درج: ${closing.cashInDrawer})`
        : `إعادة فتح يومية تاريخ: ${closing.date}`
      ).slice(0, 1000),
      newValue: truncateStr(JSON.stringify(payload)),
    });
  }

  // --- AUDIT LOG ---
  public async getAuditLogs(): Promise<AuditLog[]> {
    try {
      const q = query(
        collection(db, COLLECTIONS.AUDIT),
        orderBy('timestamp', 'desc'),
        limit(200)
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as AuditLog);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.AUDIT);
    }
  }

  public async addAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newLog = stripUndefined({
      id,
      timestamp: new Date().toISOString(),
      userId: String(entry.userId || 'system').slice(0, 128),
      userName: String(entry.userName || 'system').slice(0, 160),
      action: entry.action,
      entityType: entry.entityType,
      entityId: String(entry.entityId || 'unknown').slice(0, 128),
      details: String(entry.details || '').slice(0, 1000),
      oldValue: truncateStr(entry.oldValue),
      newValue: truncateStr(entry.newValue),
    });

    try {
      await setDoc(doc(db, COLLECTIONS.AUDIT, id), newLog);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.AUDIT}/${id}`);
    }
  }

  private async safeAddAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    try {
      await this.addAuditLog(entry);
    } catch (e) {
      console.warn('Non-fatal audit log error:', e);
    }
  }

  // --- NOTIFICATIONS ---
  public async getNotifications(): Promise<LoginNotification[]> {
    try {
      const q = query(
        collection(db, COLLECTIONS.NOTIFICATIONS),
        orderBy('timestamp', 'desc'),
        limit(120)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map(d => d.data() as AppNotification)
        .filter(isAdminNotification)
        .slice(0, 50);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.NOTIFICATIONS);
    }
  }

  public async getCustomerNotifications(customerId: string): Promise<AppNotification[]> {
    const safeCustId = sanitizeId(customerId, 'cust');
    try {
      const q = query(
        collection(db, COLLECTIONS.NOTIFICATIONS),
        where('customerId', '==', safeCustId),
        limit(60)
      );
      const snap = await getDocs(q);
      return sortNotificationsDesc(
        snap.docs.map(d => d.data() as AppNotification).filter(isCustomerNotification)
      ).slice(0, 50);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.NOTIFICATIONS);
    }
  }

  public subscribeCustomerNotifications(
    customerId: string,
    onUpdate: (notifications: AppNotification[]) => void,
    onError?: (error: unknown) => void
  ): () => void {
    const safeCustId = sanitizeId(customerId, 'cust');
    const q = query(
      collection(db, COLLECTIONS.NOTIFICATIONS),
      where('customerId', '==', safeCustId),
      limit(60)
    );
    return onSnapshot(
      q,
      snap => {
        const list = sortNotificationsDesc(
          snap.docs.map(d => d.data() as AppNotification).filter(isCustomerNotification)
        ).slice(0, 50);
        onUpdate(list);
      },
      err => {
        if (onError) onError(err);
        else console.warn('Customer notifications listener warning:', err);
      }
    );
  }

  public async addNotification(notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>): Promise<void> {
    const notifDoc = buildNotificationDoc(notif, notif.recipientRole === 'customer' ? 'notif_c' : 'notif');
    try {
      await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifDoc.id), notifDoc.data);
    } catch (error) {
      console.warn('Non-fatal notification error:', error);
    }
  }

  public async markNotificationAsRead(id: string): Promise<void> {
    const safeId = sanitizeId(id, 'notif');
    const ref = doc(db, COLLECTIONS.NOTIFICATIONS, safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await setDoc(ref, { ...snap.data(), read: true });
  }

  public async markAllNotificationsAsRead(
    scope?: { recipientRole?: 'admin' | 'customer'; customerId?: string }
  ): Promise<void> {
    try {
      if (scope?.recipientRole === 'customer' && scope.customerId) {
        const safeCustId = sanitizeId(scope.customerId, 'cust');
        const q = query(
          collection(db, COLLECTIONS.NOTIFICATIONS),
          where('customerId', '==', safeCustId),
          limit(60)
        );
        const snap = await getDocs(q);
        const targets = snap.docs.filter(d => {
          const data = d.data() as AppNotification;
          return isCustomerNotification(data) && !data.read;
        });
        if (targets.length === 0) return;
        const batch = writeBatch(db);
        targets.forEach(d => batch.set(d.ref, { ...d.data(), read: true }));
        await batch.commit();
        return;
      }

      const q = query(
        collection(db, COLLECTIONS.NOTIFICATIONS),
        where('read', '==', false),
        limit(120)
      );
      const snap = await getDocs(q);
      const targets = snap.docs.filter(d => isAdminNotification(d.data() as AppNotification));
      if (targets.length === 0) return;
      const batch = writeBatch(db);
      targets.forEach(d => batch.set(d.ref, { ...d.data(), read: true }));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, COLLECTIONS.NOTIFICATIONS);
    }
  }

  // --- SETTINGS ---
  public async getSettings(): Promise<AppSettings> {
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.SETTINGS, 'app'));
      if (snap.exists()) {
        return {
          ...DEFAULT_SETTINGS,
          ...(snap.data() as AppSettings),
        };
      }
      return DEFAULT_SETTINGS;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.SETTINGS}/app`);
    }
  }

  public async saveSettings(settings: AppSettings, userId: string, userName: string): Promise<void> {
    const normalized = normalizeSettingsForDb(settings);
    try {
      await setDoc(doc(db, COLLECTIONS.SETTINGS, 'app'), normalized);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/app`);
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'update',
      entityType: 'settings',
      entityId: 'app_settings',
      details: 'تحديث إعدادات المنشأة وترويسة المطبوعات',
      newValue: truncateStr(JSON.stringify(normalized)),
    });
  }

  // --- BACKUP & RESTORE ---
  public async exportAllData(): Promise<any> {
    safeSetLocal(LOCAL_KEYS.LAST_BACKUP, new Date().toISOString());
    const [users, customers, operations, collections, expenses, invoices, closings, settings, auditLogs] =
      await Promise.all([
        this.getUsers(),
        this.getCustomers(),
        this.getOperations(),
        this.getCollections(),
        this.getExpenses(),
        this.getInvoices(),
        this.getAllClosings(),
        this.getSettings(),
        this.getAuditLogs(),
      ]);

    return {
      version: '3.0-firestore',
      exportedAt: new Date().toISOString(),
      users,
      customers,
      operations,
      collections,
      expenses,
      invoices,
      closings,
      settings,
      auditLogs,
    };
  }

  public async importAllData(data: any, userId: string, userName: string): Promise<void> {
    if (!data || typeof data !== 'object') {
      throw new Error('ملف النسخة الاحتياطية غير صالح.');
    }

    const writeOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    if (Array.isArray(data.users)) {
      for (const u of data.users as User[]) {
        const norm = normalizeUserForDb(u);
        writeOps.push(b => b.set(doc(db, COLLECTIONS.USERS, norm.id), norm));
      }
    }

    if (Array.isArray(data.customers)) {
      for (const c of data.customers as Customer[]) {
        const norm = normalizeCustomerForDb(c);
        writeOps.push(b => b.set(doc(db, COLLECTIONS.CUSTOMERS, norm.id), norm));
        const userPayload = buildCustomerUserPayload(norm as Customer);
        if (userPayload) {
          writeOps.push(b => b.set(doc(db, COLLECTIONS.USERS, userPayload.id), normalizeUserForDb(userPayload)));
        }
      }
    }

    if (Array.isArray(data.operations)) {
      for (const op of data.operations as Operation[]) {
        const safeId = sanitizeId(op.id, 'op');
        writeOps.push(b => b.set(doc(db, COLLECTIONS.OPERATIONS, safeId), stripUndefined({ ...op, id: safeId })));
      }
    }

    if (Array.isArray(data.collections)) {
      for (const col of data.collections as Collection[]) {
        const safeId = sanitizeId(col.id, 'col');
        writeOps.push(b => b.set(doc(db, COLLECTIONS.COLLECTIONS, safeId), stripUndefined({ ...col, id: safeId })));
      }
    }

    if (Array.isArray(data.expenses)) {
      for (const exp of data.expenses as Expense[]) {
        const safeId = sanitizeId(exp.id, 'exp');
        writeOps.push(b => b.set(doc(db, COLLECTIONS.EXPENSES, safeId), stripUndefined({ ...exp, id: safeId })));
      }
    }

    if (Array.isArray(data.invoices)) {
      for (const inv of data.invoices as SupplierInvoice[]) {
        const safeId = sanitizeId(inv.id, 'inv');
        writeOps.push(b => b.set(doc(db, COLLECTIONS.INVOICES, safeId), stripUndefined({ ...inv, id: safeId })));
      }
    }

    if (Array.isArray(data.closings)) {
      for (const cl of data.closings as DailyClosing[]) {
        const safeDate = sanitizeId(cl.date, 'day');
        writeOps.push(b => b.set(doc(db, COLLECTIONS.CLOSINGS, safeDate), stripUndefined({ ...cl })));
      }
    }

    if (data.settings) {
      const normalizedSettings = normalizeSettingsForDb(data.settings as AppSettings);
      writeOps.push(b => b.set(doc(db, COLLECTIONS.SETTINGS, 'app'), normalizedSettings));
      writeOps.push(b =>
        b.set(doc(db, COLLECTIONS.META, 'setup'), {
          isSetup: true,
          businessName: normalizedSettings.businessName || 'المؤسسة التجارية',
          createdAt: new Date().toISOString(),
        })
      );
    }

    try {
      await commitInChunks(writeOps, 300);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'importAllData');
    }

    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'update',
      entityType: 'settings',
      entityId: 'backup_restore',
      details: 'استعادة كاملة لقاعدة البيانات من ملف نسخة احتياطية',
    });
  }

  public async clearAllData(userId: string, userName: string): Promise<void> {
    const colNames = [
      COLLECTIONS.CUSTOMERS,
      COLLECTIONS.OPERATIONS,
      COLLECTIONS.COLLECTIONS,
      COLLECTIONS.EXPENSES,
      COLLECTIONS.INVOICES,
      COLLECTIONS.CLOSINGS,
      COLLECTIONS.NOTIFICATIONS,
      COLLECTIONS.USERS,
      COLLECTIONS.AUDIT,
    ];

    try {
      const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const colName of colNames) {
        const snap = await getDocs(query(collection(db, colName), limit(500)));
        snap.docs.forEach(d => {
          deleteOps.push(b => b.delete(d.ref));
        });
      }
      deleteOps.push(b => b.delete(doc(db, COLLECTIONS.META, 'setup')));
      deleteOps.push(b => b.delete(doc(db, COLLECTIONS.SETTINGS, 'app')));

      await commitInChunks(deleteOps, 350);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'clearAllData');
    }

    // Best-effort log after wipe if needed (kept quiet if user immediately re-initializes)
    await this.safeAddAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'settings',
      entityId: 'clear_all',
      details: 'تفريغ كامل البيانات وبدء سجلات جديدة فارغة',
    });
  }
}

// Export singleton instance of storage service
export const storageService: IStorageService = new FirestoreStorageService();
