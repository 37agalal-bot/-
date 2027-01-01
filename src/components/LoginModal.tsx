import React, { useState } from 'react';
import {
  Lock,
  User,
  AlertCircle,
  KeyRound,
  LogIn,
} from 'lucide-react';
import { checkBruteForceLock, recordFailedLogin, resetFailedLogins, sanitizeInput } from '../utils/crypto.ts';
import { Button } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

interface LoginModalProps {
  onLoginSuccess: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
}

export const LoginModal: React.FC<LoginModalProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanUser = sanitizeInput(username.trim());
    if (!cleanUser || !password) return;

    const lock = checkBruteForceLock(cleanUser);
    if (lock.isLocked) {
      setErrorMessage(ar.auth.accountLocked.replace('{seconds}', lock.remainingSeconds.toString()));
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onLoginSuccess(cleanUser, password);
      if (!result.success) {
        const attempt = recordFailedLogin(cleanUser);
        if (attempt.isLocked) {
          setErrorMessage(ar.auth.accountLocked.replace('{seconds}', attempt.lockoutSeconds.toString()));
        } else {
          setErrorMessage(
            result.error || `${ar.auth.invalidCredentials} (المحاولات المتبقية: ${attempt.attemptsRemaining})`
          );
        }
      } else {
        resetFailedLogins(cleanUser);
      }
    } catch (err: any) {
      setErrorMessage(err.message || ar.common.errorOccurred);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#F4F6FB] flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="surface-modal max-w-md w-full p-6 sm:p-9 text-right page-enter">
        {/* Brand Icon & Heading */}
        <div className="text-center pb-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#2596C4] flex items-center justify-center text-white shadow-[0_8px_20px_rgba(37,150,196,0.28)] mb-4">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#162033]">
            {ar.auth.loginTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#5B6B84] mt-1.5">{ar.auth.loginSubtitle}</p>
        </div>

        {/* Error / Lockout Banner */}
        {errorMessage && (
          <div className="mb-4 p-3.5 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              {ar.auth.username}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                required
                placeholder="اسم المستخدم"
                className="surface-input w-full pl-3 pr-10 py-3 text-sm font-semibold text-[#162033]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              {ar.auth.password}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="surface-input w-full pl-3 pr-10 py-3 text-sm text-[#162033]"
              />
            </div>
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              icon={LogIn}
              className="w-full"
            >
              {ar.auth.loginBtn}
            </Button>
          </div>
        </form>

        <div className="mt-6 pt-4 text-center rounded-xl bg-[#F4F6FB] py-2.5 px-3">
          <p className="text-[11px] text-[#5B6B84] font-semibold">
            نظام محاسبي آمن ومحمي ضد محاولات الدخول غير المصرح بها
          </p>
        </div>
      </div>
    </div>
  );
};
