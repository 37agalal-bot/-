import { Operation, Collection, Expense, SupplierInvoice, DailyClosing, Customer, StatementItem } from '../types/index.ts';

/**
 * Pure calculation functions for accounting operations, customer balances,
 * daily closing, and customer account statements.
 */

// Calculate operation total = quantity × price with rounding to 2 decimals
export function calculateOperationTotal(quantity: number, price: number): number {
  if (isNaN(quantity) || isNaN(price) || quantity < 0 || price < 0) return 0;
  return Math.round(quantity * price * 100) / 100;
}

// Format date to D.M.YYYY (as specifically specified in requirements)
export function formatDateDMY(dateInput?: string | Date): string {
  if (!dateInput) return '';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return dateInput.toString();
  const day = d.getDate();
  const month = d.getMonth() + 1;
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

// Convert Date or ISO to YYYY-MM-DD
export function toISODateString(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Format number with commas and currency
export function formatCurrency(amount: number, currency: string = 'ج.م'): string {
  const formatted = new Intl.NumberFormat('ar-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
  return `${formatted} ${currency}`;
}

// Format raw number cleanly (e.g. 1,250.50)
export function formatNumber(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

/**
 * Calculates current customer balance:
 * initialBalance + (sum of credit operations) - (sum of collections)
 * Positive balance = Customer owes us (مدين)
 * Zero = Cleared (خالص)
 * Negative balance = Customer has credit with us (دائن)
 */
export function calculateCustomerBalance(
  customer: Customer,
  operations: Operation[],
  collections: Collection[]
): number {
  const customerCreditOps = operations.filter(
    op => op.customerId === customer.id && op.type === 'credit'
  );
  const totalCreditPurchases = customerCreditOps.reduce((sum, op) => sum + op.total, 0);

  const customerCollections = collections.filter(c => c.customerId === customer.id);
  const totalPaid = customerCollections.reduce((sum, c) => sum + c.amount, 0);

  const finalBalance = (customer.initialBalance || 0) + totalCreditPurchases - totalPaid;
  return Math.round(finalBalance * 100) / 100;
}

/**
 * Reconciles the day's financial metrics:
 * Total Sales = Cash Sales + Credit Sales
 * Expenses = Sum of daily expenses
 * Invoices = Sum of supplier invoices paid
 * Daily Net Result = Total Sales − Expenses − Invoices
 * Cash In Drawer = Cash Sales + Collections − Expenses − Invoices
 * Outstanding Credit = Credit Sales for that day
 */
export function calculateDailyClosing(
  date: string,
  operations: Operation[],
  collections: Collection[],
  expenses: Expense[],
  invoices: SupplierInvoice[],
  existingClosing?: Partial<DailyClosing>
): DailyClosing {
  const dayOps = operations.filter(op => op.date === date);
  const dayCollections = collections.filter(c => c.date === date);
  const dayExpenses = expenses.filter(e => e.date === date);
  const dayInvoices = invoices.filter(inv => inv.date === date);

  let cashSales = 0;
  let creditSales = 0;

  for (const op of dayOps) {
    if (op.type === 'cash') {
      cashSales += op.total;
    } else {
      creditSales += op.total;
    }
  }

  const totalSales = Math.round((cashSales + creditSales) * 100) / 100;
  const totalCollections = Math.round(dayCollections.reduce((sum, c) => sum + (c.amount || 0), 0) * 100) / 100;
  const totalExpenses = Math.round(dayExpenses.reduce((sum, e) => sum + (e.amount || 0), 0) * 100) / 100;
  const totalInvoices = Math.round(
    dayInvoices.reduce(
      (sum, inv) => sum + (inv.paidAmount !== undefined && inv.paidAmount !== null ? Number(inv.paidAmount) : Number(inv.amount) || 0),
      0
    ) * 100
  ) / 100;

  // Daily Result = Total Sales − Expenses − Invoices
  const dailyNetResult = Math.round((totalSales - totalExpenses - totalInvoices) * 100) / 100;

  // Cash In Drawer = Cash Sales + Collections − Expenses − Invoices
  const cashInDrawer = Math.round((cashSales + totalCollections - totalExpenses - totalInvoices) * 100) / 100;

  return {
    date,
    isClosed: existingClosing?.isClosed ?? false,
    closedAt: existingClosing?.closedAt,
    closedByUserId: existingClosing?.closedByUserId,
    closedByUserName: existingClosing?.closedByUserName,
    totalSales,
    cashSales: Math.round(cashSales * 100) / 100,
    creditSales: Math.round(creditSales * 100) / 100,
    totalCollections,
    totalExpenses,
    totalInvoices,
    dailyNetResult,
    cashInDrawer,
    outstandingCredit: Math.round(creditSales * 100) / 100,
    notes: existingClosing?.notes || '',
  };
}

/**
 * Builds chronological Customer Account Statement filtered by date range
 */
export function buildCustomerStatement(
  customer: Customer,
  operations: Operation[],
  collections: Collection[],
  fromDate?: string,
  toDate?: string
): {
  openingBalance: number;
  items: StatementItem[];
  periodDebits: number;
  periodCredits: number;
  closingBalance: number;
} {
  // Sort all events chronologically
  const creditOps = operations
    .filter(op => op.customerId === customer.id && op.type === 'credit')
    .map(op => ({
      id: op.id,
      date: op.date,
      time: op.time,
      type: 'sale' as const,
      description: `فاتورة مبيعات: ${op.description} (العدد ${op.quantity} × ${op.price})`,
      debit: op.total,
      credit: 0,
      createdAt: op.createdAt || `${op.date}T${op.time || '00:00'}:00`,
      referenceId: op.id,
    }));

  const customerCollections = collections
    .filter(c => c.customerId === customer.id)
    .map(c => ({
      id: c.id,
      date: c.date,
      time: c.time,
      type: 'collection' as const,
      description: `دفعة نقدية مسددة ${c.notes ? '- ' + c.notes : ''} ${c.receiptNumber ? `(إيصال: ${c.receiptNumber})` : ''}`,
      debit: 0,
      credit: c.amount,
      createdAt: c.createdAt || `${c.date}T${c.time || '00:00'}:00`,
      referenceId: c.id,
    }));

  const allEvents = [...creditOps, ...customerCollections].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return (a.time || '').localeCompare(b.time || '');
  });

  // Calculate opening balance before `fromDate`
  let openingBalance = customer.initialBalance || 0;
  const filteredEvents: typeof allEvents = [];

  for (const event of allEvents) {
    if (fromDate && event.date < fromDate) {
      openingBalance += event.debit - event.credit;
    } else if (!toDate || event.date <= toDate) {
      filteredEvents.push(event);
    }
  }

  let runningBalance = openingBalance;
  let periodDebits = 0;
  let periodCredits = 0;

  const items: StatementItem[] = filteredEvents.map(event => {
    runningBalance += event.debit - event.credit;
    periodDebits += event.debit;
    periodCredits += event.credit;

    return {
      id: event.id,
      date: event.date,
      time: event.time,
      type: event.type,
      description: event.description,
      debit: event.debit,
      credit: event.credit,
      balance: Math.round(runningBalance * 100) / 100,
      referenceId: event.referenceId,
    };
  });

  return {
    openingBalance: Math.round(openingBalance * 100) / 100,
    items,
    periodDebits: Math.round(periodDebits * 100) / 100,
    periodCredits: Math.round(periodCredits * 100) / 100,
    closingBalance: Math.round(runningBalance * 100) / 100,
  };
}
