import {
  User,
  Customer,
  Operation,
  Collection,
  Expense,
  SupplierInvoice,
  DailyClosing,
  AuditLog,
  LoginNotification,
  AppSettings,
  CustomerStatus,
} from '../types/index.ts';
import { calculateCustomerBalance, calculateDailyClosing } from '../utils/calculations.ts';

/**
 * Storage Service Abstraction Layer
 * Structured 1:1 to map cleanly to Firebase Authentication + Cloud Firestore.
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
  saveUser(user: User): Promise<void>;
  deleteUser(id: string): Promise<void>;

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
  saveOperation(operation: Operation, userId: string, userName: string): Promise<void>;
  deleteOperation(id: string, userId: string, userName: string): Promise<void>;

  // Collections
  getCollections(date?: string): Promise<Collection[]>;
  saveCollection(collection: Collection, userId: string, userName: string): Promise<void>;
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
  addNotification(notif: Omit<LoginNotification, 'id' | 'timestamp' | 'read'>): Promise<void>;
  markNotificationAsRead(id: string): Promise<void>;
  markAllNotificationsAsRead(): Promise<void>;

  // App Settings
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings, userId: string, userName: string): Promise<void>;

  // Backup & Restore
  exportAllData(): Promise<any>;
  importAllData(data: any, userId: string, userName: string): Promise<void>;
  clearAllData(userId: string, userName: string): Promise<void>;
}

const STORAGE_KEYS = {
  USERS: 'app_ledger_prod_users_v2',
  CUSTOMERS: 'app_ledger_prod_customers_v2',
  OPERATIONS: 'app_ledger_prod_operations_v2',
  COLLECTIONS: 'app_ledger_prod_collections_v2',
  EXPENSES: 'app_ledger_prod_expenses_v2',
  INVOICES: 'app_ledger_prod_invoices_v2',
  CLOSINGS: 'app_ledger_prod_closings_v2',
  AUDIT: 'app_ledger_prod_audit_v2',
  NOTIFICATIONS: 'app_ledger_prod_notifications_v2',
  SETTINGS: 'app_ledger_prod_settings_v2',
  SETUP_DONE: 'app_ledger_prod_setup_completed_v2',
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

class ProductionStorageService implements IStorageService {
  private getItem<T>(key: string, defaultValue: T): T {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : defaultValue;
    } catch (e) {
      console.warn(`Error reading key ${key} from storage:`, e);
      return defaultValue;
    }
  }

  private setItem<T>(key: string, value: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error(`Error saving key ${key} to storage:`, e);
    }
  }

  // --- SYSTEM SETUP ---
  public async isSystemSetup(): Promise<boolean> {
    const isDone = localStorage.getItem(STORAGE_KEYS.SETUP_DONE);
    if (!isDone) return false;
    const users = await this.getUsers();
    return users.some(u => u.role === 'admin');
  }

  public async setupSystem(
    businessName: string,
    adminUsername: string,
    passwordHash: string,
    salt: string
  ): Promise<User> {
    const cleanUser = adminUsername.trim().toLowerCase();
    const adminUser: User = {
      id: 'admin_' + Date.now(),
      username: cleanUser,
      passwordHash,
      salt,
      role: 'admin',
      name: 'المدير العام',
      createdAt: new Date().toISOString(),
      mustChangePassword: false,
      status: 'active',
    };

    const newSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      businessName: businessName.trim() || 'المؤسسة التجارية',
    };

    this.setItem(STORAGE_KEYS.USERS, [adminUser]);
    this.setItem(STORAGE_KEYS.SETTINGS, newSettings);
    this.setItem(STORAGE_KEYS.CUSTOMERS, []);
    this.setItem(STORAGE_KEYS.OPERATIONS, []);
    this.setItem(STORAGE_KEYS.COLLECTIONS, []);
    this.setItem(STORAGE_KEYS.EXPENSES, []);
    this.setItem(STORAGE_KEYS.INVOICES, []);
    this.setItem(STORAGE_KEYS.CLOSINGS, []);
    this.setItem(STORAGE_KEYS.NOTIFICATIONS, []);
    this.setItem(STORAGE_KEYS.AUDIT, [
      {
        id: 'aud_setup_' + Date.now(),
        timestamp: new Date().toISOString(),
        userId: adminUser.id,
        userName: adminUser.name,
        action: 'create',
        entityType: 'settings',
        entityId: 'initial_setup',
        details: `تهيئة النظام لأول مرة للمنشأة: ${newSettings.businessName}، وبدء العمل بنجاح.`,
      },
    ]);
    localStorage.setItem(STORAGE_KEYS.SETUP_DONE, 'true');

    return adminUser;
  }

  private syncCustomerUserRecord(customer: Customer): void {
    const cleanUsername = customer.username?.trim().toLowerCase();
    if (!cleanUsername || !customer.passwordHash || !customer.salt) {
      return;
    }

    const users = this.getItem<User[]>(STORAGE_KEYS.USERS, []);
    const existingIdx = users.findIndex(u => u.customerId === customer.id);

    // Prevent colliding with an unrelated admin or another customer's username
    const conflictingUser = users.find(
      u => u.username.trim().toLowerCase() === cleanUsername && u.customerId !== customer.id
    );
    if (conflictingUser) {
      return;
    }

    if (existingIdx >= 0) {
      users[existingIdx] = {
        ...users[existingIdx],
        username: cleanUsername,
        passwordHash: customer.passwordHash,
        salt: customer.salt,
        name: customer.name,
        status: customer.status || 'active',
        role: 'customer',
        customerId: customer.id,
      };
    } else {
      users.push({
        id: 'usr_c_' + customer.id,
        username: cleanUsername,
        passwordHash: customer.passwordHash,
        salt: customer.salt,
        role: 'customer',
        customerId: customer.id,
        name: customer.name,
        createdAt: customer.createdAt || new Date().toISOString(),
        mustChangePassword: false,
        status: customer.status || 'active',
      });
    }

    this.setItem(STORAGE_KEYS.USERS, users);
  }

  private repairOrphanedCustomerUsers(): void {
    const customers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const users = this.getItem<User[]>(STORAGE_KEYS.USERS, []);
    let changed = false;

    for (const cust of customers) {
      const cleanUsername = cust.username?.trim().toLowerCase();
      if (!cleanUsername || !cust.passwordHash || !cust.salt) continue;

      const existingIdx = users.findIndex(u => u.customerId === cust.id);
      const conflict = users.find(
        u => u.username.trim().toLowerCase() === cleanUsername && u.customerId !== cust.id
      );
      if (conflict) continue;

      if (existingIdx >= 0) {
        const u = users[existingIdx];
        if (
          u.username.trim().toLowerCase() !== cleanUsername ||
          u.passwordHash !== cust.passwordHash ||
          u.salt !== cust.salt ||
          u.name !== cust.name ||
          u.status !== (cust.status || 'active')
        ) {
          users[existingIdx] = {
            ...u,
            username: cleanUsername,
            passwordHash: cust.passwordHash,
            salt: cust.salt,
            name: cust.name,
            status: cust.status || 'active',
          };
          changed = true;
        }
      } else {
        users.push({
          id: 'usr_c_' + cust.id,
          username: cleanUsername,
          passwordHash: cust.passwordHash,
          salt: cust.salt,
          role: 'customer',
          customerId: cust.id,
          name: cust.name,
          createdAt: cust.createdAt || new Date().toISOString(),
          mustChangePassword: false,
          status: cust.status || 'active',
        });
        changed = true;
      }
    }

    if (changed) {
      this.setItem(STORAGE_KEYS.USERS, users);
    }
  }

  // --- USERS ---
  public async getUsers(): Promise<User[]> {
    this.repairOrphanedCustomerUsers();
    return this.getItem<User[]>(STORAGE_KEYS.USERS, []);
  }

  public async getUserByUsername(username: string): Promise<User | null> {
    const users = await this.getUsers();
    const clean = username.trim().toLowerCase();
    return users.find(u => u.username.trim().toLowerCase() === clean) || null;
  }

  public async getUserById(id: string): Promise<User | null> {
    const users = await this.getUsers();
    return users.find(u => u.id === id) || null;
  }

  public async saveUser(user: User): Promise<void> {
    const users = await this.getUsers();
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) {
      users[idx] = user;
    } else {
      users.push(user);
    }
    this.setItem(STORAGE_KEYS.USERS, users);
  }

  public async deleteUser(id: string): Promise<void> {
    let users = await this.getUsers();
    users = users.filter(u => u.id !== id);
    this.setItem(STORAGE_KEYS.USERS, users);
  }

  // --- CUSTOMERS ---
  public async getCustomers(): Promise<Customer[]> {
    const customers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const operations = await this.getOperations();
    const collections = await this.getCollections();

    // Recompute current balances dynamically from live transactions
    return customers.map(c => {
      const calculated = calculateCustomerBalance(c, operations, collections);
      return {
        ...c,
        status: c.status || 'active',
        currentBalance: calculated,
      };
    });
  }

  public async getCustomerById(id: string): Promise<Customer | null> {
    const customers = await this.getCustomers();
    return customers.find(c => c.id === id) || null;
  }

  public async saveCustomer(customer: Customer, userId: string, userName: string): Promise<void> {
    const customers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const idx = customers.findIndex(c => c.id === customer.id);
    const isNew = idx < 0;
    const oldVal = !isNew ? JSON.stringify(customers[idx]) : undefined;

    if (isNew) {
      customers.push(customer);
    } else {
      customers[idx] = customer;
    }
    this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

    // Keep linked customer User login account strictly in sync
    this.syncCustomerUserRecord(customer);

    await this.addAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'customer',
      entityId: customer.id,
      details: `${isNew ? 'إضافة عميل جديد' : 'تعديل بيانات عميل'}: ${customer.name}`,
      oldValue: oldVal,
      newValue: JSON.stringify(customer),
    });
  }

  public async saveCustomersBatch(
    newCustomers: Customer[],
    newUsers: User[],
    userId: string,
    userName: string
  ): Promise<{ added: number; skipped: number }> {
    const existingCustomers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const existingUsers = this.getItem<User[]>(STORAGE_KEYS.USERS, []);

    const existingNames = new Set(existingCustomers.map(c => c.name.trim().toLowerCase()));
    const existingUsernames = new Set(existingUsers.map(u => u.username.trim().toLowerCase()));

    const toAddCustomers: Customer[] = [];
    const toAddUsers: User[] = [];
    let skipped = 0;

    for (const cust of newCustomers) {
      const normName = cust.name.trim().toLowerCase();
      if (existingNames.has(normName)) {
        skipped++;
        continue;
      }

      existingNames.add(normName);
      toAddCustomers.push(cust);

      // Find corresponding user credential if created
      const matchingUser = newUsers.find(u => u.customerId === cust.id);
      if (matchingUser) {
        const cleanUser = matchingUser.username.trim().toLowerCase();
        if (!existingUsernames.has(cleanUser)) {
          existingUsernames.add(cleanUser);
          toAddUsers.push({
            ...matchingUser,
            username: cleanUser,
          });
        }
      }
    }

    const mergedCustomers = [...existingCustomers, ...toAddCustomers];
    const mergedUsers = [...existingUsers, ...toAddUsers];

    this.setItem(STORAGE_KEYS.CUSTOMERS, mergedCustomers);
    this.setItem(STORAGE_KEYS.USERS, mergedUsers);

    await this.addAuditLog({
      userId,
      userName,
      action: 'create',
      entityType: 'customer',
      entityId: 'bulk_import_' + Date.now(),
      details: `استيراد جماعي للعملاء: تم إضافة ${toAddCustomers.length} عميل جديد، وتخطي ${skipped} مكرر.`,
    });

    return { added: toAddCustomers.length, skipped };
  }

  public async toggleCustomerStatus(
    customerId: string,
    status: CustomerStatus,
    userId: string,
    userName: string
  ): Promise<void> {
    const customers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const target = customers.find(c => c.id === customerId);
    if (!target) return;

    target.status = status;
    target.updatedAt = new Date().toISOString();
    this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

    // Also update customer User record status if exists
    const users = await this.getUsers();
    const user = users.find(u => u.customerId === customerId);
    if (user) {
      user.status = status;
      this.setItem(STORAGE_KEYS.USERS, users);
    }

    await this.addAuditLog({
      userId,
      userName,
      action: 'update',
      entityType: 'customer',
      entityId: customerId,
      details: `تعديل حالة العميل ${target.name} إلى: ${status === 'active' ? 'نشط' : 'موقوف'}`,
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
    const customers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const targetCust = customers.find(c => c.id === customerId);
    if (!targetCust) return;

    targetCust.plainPasswordPreview = plainPasswordPreview;
    targetCust.passwordHash = passwordHash;
    targetCust.salt = salt;
    targetCust.hasLoginAccount = true;
    targetCust.updatedAt = new Date().toISOString();
    this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

    const users = await this.getUsers();
    let user = users.find(u => u.customerId === customerId);
    if (user) {
      user.passwordHash = passwordHash;
      user.salt = salt;
      user.status = targetCust.status;
    } else {
      user = {
        id: 'usr_c_' + Date.now(),
        username: (targetCust.username || `user_${Date.now()}`).trim().toLowerCase(),
        passwordHash,
        salt,
        role: 'customer',
        customerId,
        name: targetCust.name,
        createdAt: new Date().toISOString(),
        status: targetCust.status,
      };
      users.push(user);
    }
    this.setItem(STORAGE_KEYS.USERS, users);

    await this.addAuditLog({
      userId,
      userName,
      action: 'password_change',
      entityType: 'customer',
      entityId: customerId,
      details: `إعادة تعيين وتوليد كلمة مرور جديدة لحساب العميل: ${targetCust.name}`,
    });
  }

  public async deleteCustomer(id: string, userId: string, userName: string): Promise<void> {
    const customers = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const target = customers.find(c => c.id === id);
    if (!target) return;

    const remaining = customers.filter(c => c.id !== id);
    this.setItem(STORAGE_KEYS.CUSTOMERS, remaining);

    const users = await this.getUsers();
    const customerUser = users.find(u => u.customerId === id);
    if (customerUser) {
      await this.deleteUser(customerUser.id);
    }

    await this.addAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'customer',
      entityId: id,
      details: `حذف العميل: ${target.name}`,
      oldValue: JSON.stringify(target),
    });
  }

  // --- OPERATIONS ---
  public async getOperations(date?: string): Promise<Operation[]> {
    const ops = this.getItem<Operation[]>(STORAGE_KEYS.OPERATIONS, []);
    if (!date) return ops;
    return ops.filter(op => op.date === date);
  }

  public async saveOperation(operation: Operation, userId: string, userName: string): Promise<void> {
    const ops = this.getItem<Operation[]>(STORAGE_KEYS.OPERATIONS, []);
    const idx = ops.findIndex(o => o.id === operation.id);
    const isNew = idx < 0;
    const oldVal = !isNew ? JSON.stringify(ops[idx]) : undefined;

    if (isNew) {
      ops.push(operation);
    } else {
      ops[idx] = operation;
    }
    this.setItem(STORAGE_KEYS.OPERATIONS, ops);

    await this.addAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'operation',
      entityId: operation.id,
      details: `${isNew ? 'إضافة سطر بيع' : 'تعديل سطر بيع'}: عربية ${operation.cartVehicle} - ${operation.customerName} - الناتج ${operation.total}`,
      oldValue: oldVal,
      newValue: JSON.stringify(operation),
    });
  }

  public async deleteOperation(id: string, userId: string, userName: string): Promise<void> {
    const ops = this.getItem<Operation[]>(STORAGE_KEYS.OPERATIONS, []);
    const target = ops.find(o => o.id === id);
    if (!target) return;

    const remaining = ops.filter(o => o.id !== id);
    this.setItem(STORAGE_KEYS.OPERATIONS, remaining);

    await this.addAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'operation',
      entityId: id,
      details: `حذف سطر بيع: ${target.customerName} - ${target.description} (م ${target.rowNumber})`,
      oldValue: JSON.stringify(target),
    });
  }

  // --- COLLECTIONS ---
  public async getCollections(date?: string): Promise<Collection[]> {
    const cols = this.getItem<Collection[]>(STORAGE_KEYS.COLLECTIONS, []);
    if (!date) return cols;
    return cols.filter(c => c.date === date);
  }

  public async saveCollection(collection: Collection, userId: string, userName: string): Promise<void> {
    const cols = this.getItem<Collection[]>(STORAGE_KEYS.COLLECTIONS, []);
    const idx = cols.findIndex(c => c.id === collection.id);
    const isNew = idx < 0;
    const oldVal = !isNew ? JSON.stringify(cols[idx]) : undefined;

    if (isNew) {
      cols.push(collection);
    } else {
      cols[idx] = collection;
    }
    this.setItem(STORAGE_KEYS.COLLECTIONS, cols);

    await this.addAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'collection',
      entityId: collection.id,
      details: `${isNew ? 'تسجيل تحصيل جديد' : 'تعديل تحصيل'}: العميل ${collection.customerName} - مبلغ ${collection.amount}`,
      oldValue: oldVal,
      newValue: JSON.stringify(collection),
    });
  }

  public async deleteCollection(id: string, userId: string, userName: string): Promise<void> {
    const cols = this.getItem<Collection[]>(STORAGE_KEYS.COLLECTIONS, []);
    const target = cols.find(c => c.id === id);
    if (!target) return;

    const remaining = cols.filter(c => c.id !== id);
    this.setItem(STORAGE_KEYS.COLLECTIONS, remaining);

    await this.addAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'collection',
      entityId: id,
      details: `حذف دفعة تحصيل: ${target.customerName} بمبلغ ${target.amount}`,
      oldValue: JSON.stringify(target),
    });
  }

  // --- EXPENSES ---
  public async getExpenses(date?: string): Promise<Expense[]> {
    const expenses = this.getItem<Expense[]>(STORAGE_KEYS.EXPENSES, []);
    if (!date) return expenses;
    return expenses.filter(e => e.date === date);
  }

  public async saveExpense(expense: Expense, userId: string, userName: string): Promise<void> {
    const expenses = this.getItem<Expense[]>(STORAGE_KEYS.EXPENSES, []);
    const idx = expenses.findIndex(e => e.id === expense.id);
    const isNew = idx < 0;
    const oldVal = !isNew ? JSON.stringify(expenses[idx]) : undefined;

    if (isNew) {
      expenses.push(expense);
    } else {
      expenses[idx] = expense;
    }
    this.setItem(STORAGE_KEYS.EXPENSES, expenses);

    await this.addAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'expense',
      entityId: expense.id,
      details: `${isNew ? 'تسجيل مصروف' : 'تعديل مصروف'}: ${expense.category} - مبلغ ${expense.amount}`,
      oldValue: oldVal,
      newValue: JSON.stringify(expense),
    });
  }

  public async deleteExpense(id: string, userId: string, userName: string): Promise<void> {
    const expenses = this.getItem<Expense[]>(STORAGE_KEYS.EXPENSES, []);
    const target = expenses.find(e => e.id === id);
    if (!target) return;

    const remaining = expenses.filter(e => e.id !== id);
    this.setItem(STORAGE_KEYS.EXPENSES, remaining);

    await this.addAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'expense',
      entityId: id,
      details: `حذف مصروف: ${target.category} بمبلغ ${target.amount}`,
      oldValue: JSON.stringify(target),
    });
  }

  // --- SUPPLIER INVOICES ---
  public async getInvoices(date?: string): Promise<SupplierInvoice[]> {
    const invoices = this.getItem<SupplierInvoice[]>(STORAGE_KEYS.INVOICES, []);
    if (!date) return invoices;
    return invoices.filter(inv => inv.date === date);
  }

  public async saveInvoice(invoice: SupplierInvoice, userId: string, userName: string): Promise<void> {
    const invoices = this.getItem<SupplierInvoice[]>(STORAGE_KEYS.INVOICES, []);
    const idx = invoices.findIndex(i => i.id === invoice.id);
    const isNew = idx < 0;
    const oldVal = !isNew ? JSON.stringify(invoices[idx]) : undefined;

    if (isNew) {
      invoices.push(invoice);
    } else {
      invoices[idx] = invoice;
    }
    this.setItem(STORAGE_KEYS.INVOICES, invoices);

    await this.addAuditLog({
      userId,
      userName,
      action: isNew ? 'create' : 'update',
      entityType: 'invoice',
      entityId: invoice.id,
      details: `${isNew ? 'تسجيل فاتورة مورد' : 'تعديل فاتورة مورد'}: ${invoice.supplierName} - مدفوع ${invoice.paidAmount}`,
      oldValue: oldVal,
      newValue: JSON.stringify(invoice),
    });
  }

  public async deleteInvoice(id: string, userId: string, userName: string): Promise<void> {
    const invoices = this.getItem<SupplierInvoice[]>(STORAGE_KEYS.INVOICES, []);
    const target = invoices.find(i => i.id === id);
    if (!target) return;

    const remaining = invoices.filter(i => i.id !== id);
    this.setItem(STORAGE_KEYS.INVOICES, remaining);

    await this.addAuditLog({
      userId,
      userName,
      action: 'delete',
      entityType: 'invoice',
      entityId: id,
      details: `حذف فاتورة مورد: ${target.supplierName}`,
      oldValue: JSON.stringify(target),
    });
  }

  // --- DAILY CLOSING ---
  public async getAllClosings(): Promise<DailyClosing[]> {
    return this.getItem<DailyClosing[]>(STORAGE_KEYS.CLOSINGS, []);
  }

  public async getDailyClosing(date: string): Promise<DailyClosing | null> {
    const closings = await this.getAllClosings();
    const found = closings.find(c => c.date === date);
    if (found) return found;

    // Calculate current live day metrics
    const operations = await this.getOperations();
    const collections = await this.getCollections();
    const expenses = await this.getExpenses();
    const invoices = await this.getInvoices();

    return calculateDailyClosing(date, operations, collections, expenses, invoices);
  }

  public async saveDailyClosing(closing: DailyClosing, userId: string, userName: string): Promise<void> {
    const closings = await this.getAllClosings();
    const idx = closings.findIndex(c => c.date === closing.date);
    if (idx >= 0) {
      closings[idx] = closing;
    } else {
      closings.push(closing);
    }
    this.setItem(STORAGE_KEYS.CLOSINGS, closings);

    await this.addAuditLog({
      userId,
      userName,
      action: closing.isClosed ? 'close_day' : 'reopen_day',
      entityType: 'closing',
      entityId: closing.date,
      details: closing.isClosed
        ? `إقفال حسابات يومية تاريخ: ${closing.date} (صافي: ${closing.dailyNetResult} / درج: ${closing.cashInDrawer})`
        : `إعادة فتح يومية تاريخ: ${closing.date}`,
      newValue: JSON.stringify(closing),
    });
  }

  // --- AUDIT LOG ---
  public async getAuditLogs(): Promise<AuditLog[]> {
    const logs = this.getItem<AuditLog[]>(STORAGE_KEYS.AUDIT, []);
    return logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public async addAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    const logs = this.getItem<AuditLog[]>(STORAGE_KEYS.AUDIT, []);
    const newLog: AuditLog = {
      ...entry,
      id: 'aud_' + Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
    };
    logs.unshift(newLog);
    if (logs.length > 2000) logs.length = 2000;
    this.setItem(STORAGE_KEYS.AUDIT, logs);
  }

  // --- NOTIFICATIONS ---
  public async getNotifications(): Promise<LoginNotification[]> {
    const notifs = this.getItem<LoginNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    return notifs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public async addNotification(notif: Omit<LoginNotification, 'id' | 'timestamp' | 'read'>): Promise<void> {
    const notifs = this.getItem<LoginNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    const item: LoginNotification = {
      ...notif,
      id: 'notif_' + Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
      read: false,
    };
    notifs.unshift(item);
    if (notifs.length > 50) notifs.length = 50;
    this.setItem(STORAGE_KEYS.NOTIFICATIONS, notifs);
  }

  public async markNotificationAsRead(id: string): Promise<void> {
    const notifs = this.getItem<LoginNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    const target = notifs.find(n => n.id === id);
    if (target) {
      target.read = true;
      this.setItem(STORAGE_KEYS.NOTIFICATIONS, notifs);
    }
  }

  public async markAllNotificationsAsRead(): Promise<void> {
    const notifs = this.getItem<LoginNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    notifs.forEach(n => (n.read = true));
    this.setItem(STORAGE_KEYS.NOTIFICATIONS, notifs);
  }

  // --- SETTINGS ---
  public async getSettings(): Promise<AppSettings> {
    return this.getItem<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  }

  public async saveSettings(settings: AppSettings, userId: string, userName: string): Promise<void> {
    this.setItem(STORAGE_KEYS.SETTINGS, settings);
    await this.addAuditLog({
      userId,
      userName,
      action: 'update',
      entityType: 'settings',
      entityId: 'app_settings',
      details: 'تحديث إعدادات المنشأة وترويسة المطبوعات',
      newValue: JSON.stringify(settings),
    });
  }

  // --- BACKUP & RESTORE ---
  public async exportAllData(): Promise<any> {
    localStorage.setItem(STORAGE_KEYS.LAST_BACKUP, new Date().toISOString());
    return {
      version: '2.0-production',
      exportedAt: new Date().toISOString(),
      users: await this.getUsers(),
      customers: await this.getCustomers(),
      operations: await this.getOperations(),
      collections: await this.getCollections(),
      expenses: await this.getExpenses(),
      invoices: await this.getInvoices(),
      closings: await this.getAllClosings(),
      settings: await this.getSettings(),
      auditLogs: await this.getAuditLogs(),
    };
  }

  public async importAllData(data: any, userId: string, userName: string): Promise<void> {
    if (!data) {
      throw new Error('ملف النسخة الاحتياطية غير صالح.');
    }

    if (Array.isArray(data.users)) this.setItem(STORAGE_KEYS.USERS, data.users);
    if (Array.isArray(data.customers)) this.setItem(STORAGE_KEYS.CUSTOMERS, data.customers);
    if (Array.isArray(data.operations)) this.setItem(STORAGE_KEYS.OPERATIONS, data.operations);
    if (Array.isArray(data.collections)) this.setItem(STORAGE_KEYS.COLLECTIONS, data.collections);
    if (Array.isArray(data.expenses)) this.setItem(STORAGE_KEYS.EXPENSES, data.expenses);
    if (Array.isArray(data.invoices)) this.setItem(STORAGE_KEYS.INVOICES, data.invoices);
    if (Array.isArray(data.closings)) this.setItem(STORAGE_KEYS.CLOSINGS, data.closings);
    if (data.settings) this.setItem(STORAGE_KEYS.SETTINGS, data.settings);
    localStorage.setItem(STORAGE_KEYS.SETUP_DONE, 'true');

    await this.addAuditLog({
      userId,
      userName,
      action: 'update',
      entityType: 'settings',
      entityId: 'backup_restore',
      details: 'استعادة كاملة لقاعدة البيانات من ملف نسخة احتياطية',
    });
  }

  public async clearAllData(userId: string, userName: string): Promise<void> {
    this.setItem(STORAGE_KEYS.CUSTOMERS, []);
    this.setItem(STORAGE_KEYS.OPERATIONS, []);
    this.setItem(STORAGE_KEYS.COLLECTIONS, []);
    this.setItem(STORAGE_KEYS.EXPENSES, []);
    this.setItem(STORAGE_KEYS.INVOICES, []);
    this.setItem(STORAGE_KEYS.CLOSINGS, []);
    this.setItem(STORAGE_KEYS.NOTIFICATIONS, []);

    await this.addAuditLog({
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
export const storageService: IStorageService = new ProductionStorageService();
