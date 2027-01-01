import {
  AppNotification,
  Collection,
  Operation,
} from '../types/index.ts';
import { formatCurrency, formatDateDMY, formatNumber } from './calculations.ts';

export type BrowserNotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function isCustomerNotification(n: AppNotification): boolean {
  return n.recipientRole === 'customer';
}

export function isAdminNotification(n: AppNotification): boolean {
  return n.recipientRole !== 'customer';
}

export function sortNotificationsDesc(list: AppNotification[]): AppNotification[] {
  return [...list].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
}

export function formatNotificationTime(isoTimestamp: string): string {
  if (!isoTimestamp) return '';
  const datePart = formatDateDMY(isoTimestamp);
  try {
    const d = new Date(isoTimestamp);
    if (Number.isNaN(d.getTime())) return datePart;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${datePart} - ${hh}:${mm}`;
  } catch {
    return datePart;
  }
}

export function buildOperationNotificationPayload(
  op: Operation,
  currency = 'ج.م'
): Omit<AppNotification, 'id' | 'timestamp' | 'read'> | null {
  const customerId = (op.customerId || '').trim();
  if (!customerId) return null;

  const isCash = op.type === 'cash';
  const total = Math.max(0, Number(op.total) || 0);
  const qty = Math.max(0, Number(op.quantity) || 0);
  const price = Math.max(0, Number(op.price) || 0);

  const title = isCash ? 'عملية بيع نقدي جديدة' : 'عملية بيع آجل جديدة';
  const desc = (op.description || 'صنف').trim();
  const vehiclePart = op.cartVehicle ? ` (${op.cartVehicle})` : '';
  const detailsPart = qty > 0 && price > 0 ? ` — ${formatNumber(qty)} × ${formatNumber(price)}` : '';
  const message = `تمت إضافة: ${desc}${vehiclePart} بقيمة ${formatCurrency(total, currency)}${detailsPart}.`;

  return {
    customerId,
    userName: (op.customerName || 'عميل').slice(0, 160),
    userRole: 'admin',
    recipientRole: 'customer',
    kind: 'operation_added',
    title: title.slice(0, 160),
    message: message.slice(0, 600),
    amount: total,
    referenceId: (op.id || '').slice(0, 128),
  };
}

export function buildBatchOperationsNotificationPayloads(
  ops: Operation[],
  currency = 'ج.م'
): Array<Omit<AppNotification, 'id' | 'timestamp' | 'read'>> {
  const grouped = new Map<string, Operation[]>();
  for (const op of ops) {
    const cid = (op.customerId || '').trim();
    if (!cid) continue;
    const list = grouped.get(cid);
    if (list) list.push(op);
    else grouped.set(cid, [op]);
  }

  const payloads: Array<Omit<AppNotification, 'id' | 'timestamp' | 'read'>> = [];
  for (const [customerId, group] of grouped.entries()) {
    if (group.length === 1) {
      const single = buildOperationNotificationPayload(group[0], currency);
      if (single) payloads.push(single);
      continue;
    }

    const totalSum = Math.max(
      0,
      group.reduce((sum, o) => sum + (Number(o.total) || 0), 0)
    );
    const creditSum = group
      .filter(o => o.type !== 'cash')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const cashSum = group
      .filter(o => o.type === 'cash')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    const parts: string[] = [];
    if (creditSum > 0) parts.push(`آجل: ${formatCurrency(creditSum, currency)}`);
    if (cashSum > 0) parts.push(`نقدي: ${formatCurrency(cashSum, currency)}`);
    const breakdown = parts.length > 0 ? ` (${parts.join('، ')})` : '';

    payloads.push({
      customerId,
      userName: (group[0].customerName || 'عميل').slice(0, 160),
      userRole: 'admin',
      recipientRole: 'customer',
      kind: 'operations_batch_added',
      title: `تمت إضافة ${group.length} عمليات بيع جديدة`.slice(0, 160),
      message: `إجمالي العمليات المضافة لحسابك: ${formatCurrency(totalSum, currency)}${breakdown}.`.slice(0, 600),
      amount: Math.round(totalSum * 100) / 100,
      referenceId: 'bulk_paste',
    });
  }

  return payloads;
}

export function buildCollectionNotificationPayload(
  col: Collection,
  currency = 'ج.م'
): Omit<AppNotification, 'id' | 'timestamp' | 'read'> | null {
  const customerId = (col.customerId || '').trim();
  if (!customerId) return null;

  const amount = Math.max(0, Number(col.amount) || 0);
  const receiptPart = col.receiptNumber ? ` (إيصال رقم ${col.receiptNumber})` : '';
  const notesPart = col.notes ? ` — ${col.notes}` : '';

  return {
    customerId,
    userName: (col.customerName || 'عميل').slice(0, 160),
    userRole: 'admin',
    recipientRole: 'customer',
    kind: 'collection_added',
    title: 'تم تسجيل دفعة سداد جديدة',
    message: `تم استلام مبلغ ${formatCurrency(amount, currency)}${receiptPart}${notesPart}.`.slice(0, 600),
    amount,
    referenceId: (col.id || '').slice(0, 128),
  };
}

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  try {
    if (typeof window === 'undefined' || !('Notification' in window) || !window.Notification) {
      return 'unsupported';
    }
    const perm = window.Notification.permission;
    if (perm === 'granted' || perm === 'denied' || perm === 'default') return perm;
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotifPermission> {
  try {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !window.Notification ||
      typeof window.Notification.requestPermission !== 'function'
    ) {
      return 'unsupported';
    }
    const res = await window.Notification.requestPermission();
    if (res === 'granted' || res === 'denied' || res === 'default') return res;
    return getBrowserNotificationPermission();
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function showBrowserNotification(title: string, body: string, tag?: string): void {
  try {
    if (getBrowserNotificationPermission() !== 'granted') return;
    const notif = new window.Notification(title, {
      body,
      dir: 'rtl',
      lang: 'ar',
      tag: tag || `ledger_${Date.now()}`,
    });
    notif.onclick = () => {
      try {
        window.focus();
        notif.close();
      } catch {
        // ignore focus errors
      }
    };
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification;
    // in-app live toast & bell remain active seamlessly.
  }
}
