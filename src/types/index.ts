/**
 * Core type definitions for Daily Sales & Accounts Ledger
 */

export type UserRole = 'admin' | 'customer';

export type CustomerStatus = 'active' | 'suspended';

export interface User {
  id: string;
  username: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  customerId?: string; // Links to Customer if role is 'customer'
  name: string;
  createdAt: string;
  lastLoginAt?: string;
  mustChangePassword?: boolean;
  status?: CustomerStatus;
  recoveryEmail?: string; // Verified Google email used to recover admin password
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  initialBalance: number; // Positive = customer owes us (debit / مدين), Negative = credit
  currentBalance: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  hasLoginAccount?: boolean;
  username?: string;
  passwordHash?: string;
  salt?: string;
  status: CustomerStatus; // 'active' | 'suspended'
  plainPasswordPreview?: string; // Kept in memory/storage for admin handout
}

export type OperationType = 'credit' | 'cash'; // آجل أو نقدي

export interface Operation {
  id: string;
  rowNumber: number; // م (Row index)
  cartVehicle: string; // عربية (Vehicle / cart)
  customerId: string; // معرف العميل
  customerName: string; // الاسم
  description: string; // البيان
  notes?: string; // ملاحظات
  quantity: number; // العدد
  price: number; // السعر
  total: number; // الناتج = العدد × السعر
  type: OperationType; // آجل أم نقدي
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  createdAt: string; // ISO
  createdByUserId: string;
  createdByUserName: string;
  dayLocked?: boolean;
}

export interface Collection {
  id: string;
  customerId: string;
  customerName: string;
  amount: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  notes?: string;
  receiptNumber?: string;
  createdAt: string;
  createdByUserId: string;
  createdByUserName: string;
}

export type ExpenseCategory = 'نقل ومشال' | 'إكراميات وضيافة' | 'كهرباء ومياه' | 'إيجار' | 'صيانة' | 'رواتب وأجور' | 'نثريات أخرى';

export interface Expense {
  id: string;
  category: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string;
  createdByUserId: string;
  createdByUserName: string;
}

export interface SupplierInvoice {
  id: string;
  supplierName: string;
  invoiceNumber?: string;
  amount: number;
  paidAmount: number;
  date: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string;
  createdByUserId: string;
  createdByUserName: string;
}

export interface DailyClosing {
  date: string; // YYYY-MM-DD
  isClosed: boolean;
  closedAt?: string;
  closedByUserId?: string;
  closedByUserName?: string;
  totalSales: number; // Cash + Credit
  cashSales: number;
  creditSales: number;
  totalCollections: number;
  totalExpenses: number;
  totalInvoices: number;
  dailyNetResult: number; // Total Sales - Expenses - Invoices
  cashInDrawer: number; // Cash Sales + Collections - Expenses - Invoices
  outstandingCredit: number; // Total credit sales for the day
  notes?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  action: 'create' | 'update' | 'delete' | 'close_day' | 'reopen_day' | 'password_change' | 'login';
  entityType: 'operation' | 'collection' | 'expense' | 'invoice' | 'customer' | 'user' | 'closing' | 'settings';
  entityId: string;
  details: string;
  oldValue?: string;
  newValue?: string;
}

export type NotificationRecipientRole = 'admin' | 'customer';

export type NotificationKind =
  | 'customer_login'
  | 'operation_added'
  | 'operations_batch_added'
  | 'collection_added';

export interface AppNotification {
  id: string;
  customerId?: string;
  userName: string;
  userRole: UserRole;
  recipientRole?: NotificationRecipientRole; // 'admin' (legacy default) | 'customer'
  kind?: NotificationKind; // 'customer_login' (legacy default) | customer data event
  title?: string;
  message?: string;
  amount?: number;
  referenceId?: string;
  timestamp: string;
  read: boolean;
  ipOrDevice?: string;
}

export type LoginNotification = AppNotification;

export interface AppSettings {
  businessName: string;
  businessSubtitle: string;
  phone: string;
  address: string;
  currency: string;
  logoUrl?: string;
  a5PrintHeader: string;
  a5PrintFooter: string;
  expenseCategories: string[];
}

export interface StatementItem {
  id: string;
  date: string;
  time?: string;
  type: 'initial' | 'sale' | 'collection';
  description: string;
  debit: number; // مدين (adds to debt / مبيعات آجلة)
  credit: number; // دائن (reduces debt / تحصيلات نقدية)
  balance: number; // رصيد متحرك
  referenceId?: string;
}
