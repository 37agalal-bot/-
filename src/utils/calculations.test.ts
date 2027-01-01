import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOperationTotal,
  formatDateDMY,
  calculateCustomerBalance,
  calculateDailyClosing,
  buildCustomerStatement
} from './calculations.ts';
import {
  recordFailedLogin,
  resetFailedLogins,
  checkBruteForceLock,
  MAX_FAILED_ATTEMPTS
} from './crypto.ts';
import { Customer, Operation, Collection, Expense, SupplierInvoice } from '../types/index.ts';

test('calculateOperationTotal multiplies quantity and price with rounding', () => {
  assert.equal(calculateOperationTotal(10, 25.5), 255);
  assert.equal(calculateOperationTotal(3, 12.333), 37);
  assert.equal(calculateOperationTotal(0, 50), 0);
  assert.equal(calculateOperationTotal(-5, 50), 0);
});

test('formatDateDMY formats ISO dates into D.M.YYYY format', () => {
  assert.equal(formatDateDMY('2026-11-02'), '2.11.2026');
  assert.equal(formatDateDMY('2026-05-15'), '15.5.2026');
});

test('calculateCustomerBalance correctly tallies initial balance, credit sales and collections', () => {
  const customer: Customer = {
    id: 'c1',
    name: 'عميل تجريبي',
    initialBalance: 500,
    currentBalance: 500,
    status: 'active',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01'
  };

  const operations: Operation[] = [
    {
      id: 'op1',
      rowNumber: 1,
      cartVehicle: 'سيارة 1',
      customerId: 'c1',
      customerName: 'عميل تجريبي',
      description: 'بضاعة 1',
      quantity: 10,
      price: 100,
      total: 1000,
      type: 'credit', // Should add 1000 to debt
      date: '2026-11-01',
      time: '10:00',
      createdAt: '2026-11-01T10:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    },
    {
      id: 'op2',
      rowNumber: 2,
      cartVehicle: 'سيارة 1',
      customerId: 'c1',
      customerName: 'عميل تجريبي',
      description: 'بضاعة نقدي',
      quantity: 5,
      price: 50,
      total: 250,
      type: 'cash', // Cash sale, does NOT increase credit debt
      date: '2026-11-01',
      time: '11:00',
      createdAt: '2026-11-01T11:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    }
  ];

  const collections: Collection[] = [
    {
      id: 'col1',
      customerId: 'c1',
      customerName: 'عميل تجريبي',
      amount: 400, // Should reduce debt by 400
      date: '2026-11-01',
      time: '12:00',
      createdAt: '2026-11-01T12:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    }
  ];

  // 500 (initial) + 1000 (credit) - 400 (paid) = 1100
  const balance = calculateCustomerBalance(customer, operations, collections);
  assert.equal(balance, 1100);
});

test('calculateDailyClosing computes sales, expenses, invoices, daily result, and cash in drawer', () => {
  const operations: Operation[] = [
    {
      id: 'o1',
      rowNumber: 1,
      cartVehicle: 'عربة 1',
      customerId: 'c1',
      customerName: 'عميل 1',
      description: 'منتج أ',
      quantity: 2,
      price: 150,
      total: 300,
      type: 'cash',
      date: '2026-11-02',
      time: '09:00',
      createdAt: '2026-11-02T09:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    },
    {
      id: 'o2',
      rowNumber: 2,
      cartVehicle: 'عربة 2',
      customerId: 'c2',
      customerName: 'عميل 2',
      description: 'منتج ب',
      quantity: 4,
      price: 200,
      total: 800,
      type: 'credit',
      date: '2026-11-02',
      time: '10:00',
      createdAt: '2026-11-02T10:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    }
  ];

  const collections: Collection[] = [
    {
      id: 'col1',
      customerId: 'c3',
      customerName: 'عميل 3',
      amount: 500,
      date: '2026-11-02',
      time: '11:00',
      createdAt: '2026-11-02T11:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    }
  ];

  const expenses: Expense[] = [
    {
      id: 'e1',
      category: 'نقل ومشال',
      amount: 120,
      date: '2026-11-02',
      createdAt: '2026-11-02T12:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    }
  ];

  const invoices: SupplierInvoice[] = [
    {
      id: 'inv1',
      supplierName: 'مورد الأخشاب',
      amount: 200,
      paidAmount: 200,
      date: '2026-11-02',
      createdAt: '2026-11-02T13:00:00',
      createdByUserId: 'u1',
      createdByUserName: 'admin'
    }
  ];

  const closing = calculateDailyClosing('2026-11-02', operations, collections, expenses, invoices);

  // Total sales: 300 (cash) + 800 (credit) = 1100
  assert.equal(closing.totalSales, 1100);
  assert.equal(closing.cashSales, 300);
  assert.equal(closing.creditSales, 800);
  assert.equal(closing.totalCollections, 500);
  assert.equal(closing.totalExpenses, 120);
  assert.equal(closing.totalInvoices, 200);

  // Daily Result = Total Sales − Expenses − Invoices = 1100 - 120 - 200 = 780
  assert.equal(closing.dailyNetResult, 780);

  // Cash In Drawer = Cash Sales + Collections − Expenses − Invoices = 300 + 500 - 120 - 200 = 480
  assert.equal(closing.cashInDrawer, 480);
});

test('buildCustomerStatement produces accurate chronological statement items and running balances', () => {
  const customer: Customer = {
    id: 'c1',
    name: 'أحمد محمود',
    initialBalance: 200,
    currentBalance: 200,
    status: 'active',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01'
  };

  const operations: Operation[] = [
    {
      id: 'op1',
      rowNumber: 1,
      cartVehicle: 'عربة 1',
      customerId: 'c1',
      customerName: 'أحمد محمود',
      description: 'طلب بضاعة',
      quantity: 1,
      price: 500,
      total: 500,
      type: 'credit',
      date: '2026-11-01',
      time: '10:00',
      createdAt: '2026-11-01T10:00:00',
      createdByUserId: 'admin',
      createdByUserName: 'admin'
    }
  ];

  const collections: Collection[] = [
    {
      id: 'c1',
      customerId: 'c1',
      customerName: 'أحمد محمود',
      amount: 300,
      date: '2026-11-02',
      time: '11:00',
      createdAt: '2026-11-02T11:00:00',
      createdByUserId: 'admin',
      createdByUserName: 'admin'
    }
  ];

  const statement = buildCustomerStatement(customer, operations, collections);
  assert.equal(statement.openingBalance, 200);
  assert.equal(statement.periodDebits, 500);
  assert.equal(statement.periodCredits, 300);
  assert.equal(statement.closingBalance, 400); // 200 + 500 - 300 = 400
  assert.equal(statement.items.length, 2);
  assert.equal(statement.items[0].balance, 700);
  assert.equal(statement.items[1].balance, 400);
});

test('Brute force throttling locks user after 5 failed attempts', () => {
  const username = 'test_user_throttle';
  resetFailedLogins(username);

  let lockState = checkBruteForceLock(username);
  assert.equal(lockState.isLocked, false);

  for (let i = 1; i <= MAX_FAILED_ATTEMPTS - 1; i++) {
    const res = recordFailedLogin(username);
    assert.equal(res.isLocked, false);
    assert.equal(res.attemptsRemaining, MAX_FAILED_ATTEMPTS - i);
  }

  // 5th attempt locks
  const fifthAttempt = recordFailedLogin(username);
  assert.equal(fifthAttempt.isLocked, true);
  assert.equal(fifthAttempt.attemptsRemaining, 0);

  lockState = checkBruteForceLock(username);
  assert.equal(lockState.isLocked, true);
  assert.ok(lockState.remainingSeconds > 0);

  // Reset unlocks
  resetFailedLogins(username);
  assert.equal(checkBruteForceLock(username).isLocked, false);
});
