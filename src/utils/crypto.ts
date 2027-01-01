/**
 * Cryptographic utility functions for secure client-side password hashing
 * and brute-force throttling using standard Web Crypto API.
 */

// Generate a random cryptographic salt (hex string)
export function generateSalt(length = 16): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// Hash password with salt using SHA-256 (or PBKDF2 with iterations)
export async function hashPassword(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password + salt + 'ledger_secure_pepper_2026');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Compare password with hash
export async function verifyPassword(password: string, salt: string, storedHash: string): Promise<boolean> {
  const computed = await hashPassword(password, salt);
  return computed === storedHash;
}

// Brute-force throttling state
interface LoginAttemptRecord {
  attempts: number;
  lockedUntil?: number;
}

const loginAttemptsMap = new Map<string, LoginAttemptRecord>();

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

export function checkBruteForceLock(username: string): { isLocked: boolean; remainingSeconds: number } {
  const cleanUser = username.trim().toLowerCase();
  const record = loginAttemptsMap.get(cleanUser);
  if (!record || !record.lockedUntil) {
    return { isLocked: false, remainingSeconds: 0 };
  }

  const now = Date.now();
  if (now < record.lockedUntil) {
    const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
    return { isLocked: true, remainingSeconds };
  }

  // Lock expired
  record.attempts = 0;
  record.lockedUntil = undefined;
  return { isLocked: false, remainingSeconds: 0 };
}

export function recordFailedLogin(username: string): { isLocked: boolean; attemptsRemaining: number; lockoutSeconds: number } {
  const cleanUser = username.trim().toLowerCase();
  let record = loginAttemptsMap.get(cleanUser);
  if (!record) {
    record = { attempts: 0 };
    loginAttemptsMap.set(cleanUser, record);
  }

  record.attempts += 1;
  if (record.attempts >= MAX_FAILED_ATTEMPTS) {
    record.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
    return {
      isLocked: true,
      attemptsRemaining: 0,
      lockoutSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
    };
  }

  return {
    isLocked: false,
    attemptsRemaining: MAX_FAILED_ATTEMPTS - record.attempts,
    lockoutSeconds: 0,
  };
}

export function resetFailedLogins(username: string): void {
  const cleanUser = username.trim().toLowerCase();
  loginAttemptsMap.delete(cleanUser);
}

// Input sanitizer against XSS
export function sanitizeInput(input: string): string {
  if (!input) return '';
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Generate an Arabic-transliterated clean username from customer name
export function generateUsername(name: string, existingUsernames: string[] = []): string {
  if (!name) return `user_${Math.floor(1000 + Math.random() * 9000)}`;

  // Convert Arabic letters or English words to clean ASCII slug
  const arabicToLatinMap: Record<string, string> = {
    'أ': 'a', 'إ': 'e', 'آ': 'a', 'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th',
    'ج': 'g', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z',
    'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a',
    'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
    'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ئ': 'e', 'ؤ': 'o',
  };

  let transliterated = '';
  for (const char of name.trim().toLowerCase()) {
    if (arabicToLatinMap[char]) {
      transliterated += arabicToLatinMap[char];
    } else if (/[a-z0-9]/.test(char)) {
      transliterated += char;
    } else if (/\s+/.test(char)) {
      transliterated += '_';
    }
  }

  // Remove duplicate underscores and trim
  let base = transliterated.replace(/_+/g, '_').replace(/^_+|_+$/g, '').slice(0, 15);
  if (!base || base.length < 3) {
    base = `cust_${Math.floor(1000 + Math.random() * 9000)}`;
  }

  const existingSet = new Set(existingUsernames.map(u => u.toLowerCase()));
  if (!existingSet.has(base.toLowerCase())) {
    return base;
  }

  let counter = 1;
  while (existingSet.has(`${base}${counter}`.toLowerCase())) {
    counter++;
  }
  return `${base}${counter}`;
}

// Generate a random strong password with letters, digits, and symbol
export function generateStrongPassword(length = 9): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%';
  let pass = '';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    pass += chars[bytes[i] % chars.length];
  }
  return pass;
}

// Password strength indicator
export function calculatePasswordStrength(pass: string): {
  score: number; // 0 to 4
  label: string;
  color: string;
} {
  if (!pass) return { score: 0, label: 'فارغة', color: 'bg-slate-200' };

  let score = 0;
  if (pass.length >= 6) score++;
  if (pass.length >= 8) score++;
  if (/[A-Z]/.test(pass) || /[0-9]/.test(pass)) score++;
  if (/[^a-zA-Z0-9]/.test(pass) || (/[a-z]/.test(pass) && /[0-9]/.test(pass) && /[A-Z]/.test(pass))) score++;

  if (score <= 1) return { score: 1, label: 'ضعيفة', color: 'bg-rose-500 text-rose-700' };
  if (score === 2) return { score: 2, label: 'متوسطة', color: 'bg-amber-500 text-amber-700' };
  if (score === 3) return { score: 3, label: 'جيدة', color: 'bg-sky-500 text-sky-700' };
  return { score: 4, label: 'قوية وممتازة', color: 'bg-emerald-500 text-emerald-700' };
}

