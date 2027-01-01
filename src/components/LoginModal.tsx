import React, { useState } from 'react';
import {
  User,
  KeyRound,
  AlertCircle,
  LogIn,
  ShieldCheck,
  Users,
  Eye,
  EyeOff,
} from 'lucide-react';
import { checkBruteForceLock, recordFailedLogin, resetFailedLogins, sanitizeInput } from '../utils/crypto.ts';
import { Button } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

export type LoginRoleMode = 'customer' | 'admin';

interface LoginModalProps {
  onLoginSuccess: (
    username: string,
    password: string,
    expectedRole: LoginRoleMode
  ) => Promise<{ success: boolean; error?: string }>;
}

export const LoginModal: React.FC<LoginModalProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<LoginRoleMode>('customer');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isAdminMode = mode === 'admin';

  const switchMode = (nextMode: LoginRoleMode) => {
    setMode(nextMode);
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setErrorMessage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanUser = sanitizeInput(username.trim());
    if (!cleanUser || !password) {
      setErrorMessage('يرجى إدخال اسم المستخدم وكلمة المرور.');
      return;
    }

    const throttleKey = `${mode}:${cleanUser}`;
    const lock = checkBruteForceLock(throttleKey);
    if (lock.isLocked) {
      setErrorMessage(ar.auth.accountLocked.replace('{seconds}', lock.remainingSeconds.toString()));
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onLoginSuccess(cleanUser, password, mode);
      if (!result.success) {
        const attempt = recordFailedLogin(throttleKey);
        if (attempt.isLocked) {
          setErrorMessage(ar.auth.accountLocked.replace('{seconds}', attempt.lockoutSeconds.toString()));
        } else {
          setErrorMessage(
            result.error || `${ar.auth.invalidCredentials} (المحاولات المتبقية: ${attempt.attemptsRemaining})`
          );
        }
      } else {
        resetFailedLogins(throttleKey);
      }
    } catch (err: any) {
      setErrorMessage(err.message || ar.common.errorOccurred);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#F4F6FB] flex flex-col items-center justify-between p-4 sm:p-6"
      dir="rtl"
    >
      {/* Top spacer to keep login card vertically centered */}
      <div className="h-4 shrink-0" />

      {/* Centered Login Card (Username & Password ONLY) */}
      <main className="w-full max-w-md page-enter">
        <div className="surface-modal w-full p-7 sm:p-9 text-right">
          {/* Icon & Title */}
          <div className="text-center pb-6">
            <div
              className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-white mb-4 transition-colors duration-200 ${
                isAdminMode
                  ? 'bg-[#7C4BA0] shadow-[0_8px_20px_rgba(124,75,160,0.28)]'
                  : 'bg-[#2596C4] shadow-[0_8px_20px_rgba(37,150,196,0.28)]'
              }`}
            >
              {isAdminMode ? <ShieldCheck className="w-7 h-7" /> : <Users className="w-7 h-7" />}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-[#162033]">
              {isAdminMode ? 'تسجيل دخول مدير الموقع' : 'تسجيل دخول العملاء'}
            </h1>
            <p className="text-xs sm:text-sm text-[#5B6B84] mt-1.5">
              {isAdminMode
                ? 'أدخل اسم المستخدم وكلمة المرور للوصول إلى لوحة الإدارة'
                : 'أدخل اسم المستخدم وكلمة المرور لعرض حسابك وكشوفاتك'}
            </p>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="mb-5 p-3.5 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Username & Password Form */}
          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-bold text-[#334155] mb-1.5"
              >
                {ar.auth.username}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="أدخل اسم المستخدم"
                  className="surface-input w-full pl-3 pr-10 py-3 text-sm font-semibold text-[#162033]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-[#334155] mb-1.5"
              >
                {ar.auth.password}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="surface-input w-full pl-10 pr-10 py-3 text-sm text-[#162033]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7C8AA0] hover:text-[#162033] p-1 rounded-lg transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                variant={isAdminMode ? 'purple' : 'primary'}
                size="lg"
                loading={isSubmitting}
                icon={LogIn}
                className="w-full"
              >
                {isAdminMode ? 'دخول المدير' : 'تسجيل الدخول'}
              </Button>
            </div>
          </form>
        </div>
      </main>

      {/* Bottom Mode Switch Button (Admin Login / Back to Customer Login) */}
      <footer className="w-full max-w-md pt-6 pb-2 text-center shrink-0">
        {isAdminMode ? (
          <button
            type="button"
            onClick={() => switchMode('customer')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-white text-[#1D7AA3] hover:bg-[#E7F4FA] text-xs font-bold shadow-[0_2px_10px_rgba(22,32,51,0.05)] transition-colors cursor-pointer select-none"
          >
            <Users className="w-4 h-4" />
            <span>العودة إلى تسجيل دخول العملاء</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => switchMode('admin')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-white text-[#6B3F8D] hover:bg-[#F2EBF7] text-xs font-bold shadow-[0_2px_10px_rgba(22,32,51,0.05)] transition-colors cursor-pointer select-none"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>تسجيل دخول مدير الموقع</span>
          </button>
        )}
      </footer>
    </div>
  );
};
