import React, { useState } from 'react';
import {
  User,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  LogIn,
  ShieldCheck,
  Users,
  Eye,
  EyeOff,
  Mail,
} from 'lucide-react';
import { checkBruteForceLock, recordFailedLogin, resetFailedLogins } from '../utils/crypto.ts';
import { Button } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

export type LoginRoleMode = 'customer' | 'admin';

export interface GoogleRecoveryResult {
  success: boolean;
  error?: string;
  adminId?: string;
  adminUsername?: string;
  verifiedEmail?: string;
}

interface LoginModalProps {
  onLoginSuccess: (
    username: string,
    password: string,
    expectedRole: LoginRoleMode
  ) => Promise<{ success: boolean; error?: string }>;
  onRecoverAdminWithGoogle?: () => Promise<GoogleRecoveryResult>;
  onResetAdminPasswordAfterGoogle?: (
    adminId: string,
    newPassword: string,
    verifiedEmail: string
  ) => Promise<{ success: boolean; error?: string }>;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  onLoginSuccess,
  onRecoverAdminWithGoogle,
  onResetAdminPasswordAfterGoogle,
}) => {
  const [mode, setMode] = useState<LoginRoleMode>('customer');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Google Password Recovery state (admin only)
  const [isRecoveringGoogle, setIsRecoveringGoogle] = useState(false);
  const [recoverySession, setRecoverySession] = useState<{
    adminId: string;
    adminUsername: string;
    verifiedEmail: string;
  } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const isAdminMode = mode === 'admin';

  const switchMode = (nextMode: LoginRoleMode) => {
    setMode(nextMode);
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setErrorMessage('');
    setSuccessMessage('');
    setRecoverySession(null);
    setNewPassword('');
    setConfirmNewPassword('');
  };

  const handleStartGoogleRecovery = async () => {
    if (!onRecoverAdminWithGoogle) return;
    setErrorMessage('');
    setSuccessMessage('');
    setIsRecoveringGoogle(true);
    try {
      const res = await onRecoverAdminWithGoogle();
      if (res.success && res.adminId && res.verifiedEmail) {
        setRecoverySession({
          adminId: res.adminId,
          adminUsername: res.adminUsername || 'admin',
          verifiedEmail: res.verifiedEmail,
        });
      } else {
        setErrorMessage(res.error || 'تعذر التحقق من حساب Google المرتبط بالمدير.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر فتح نافذة تسجيل الدخول عبر Google.');
    } finally {
      setIsRecoveringGoogle(false);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoverySession || !onResetAdminPasswordAfterGoogle) return;
    setErrorMessage('');
    setSuccessMessage('');

    if (newPassword.length < 6) {
      setErrorMessage('كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف أو أرقام.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMessage('كلمتا المرور غير متطابقتين.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onResetAdminPasswordAfterGoogle(
        recoverySession.adminId,
        newPassword,
        recoverySession.verifiedEmail
      );
      if (res.success) {
        const recoveredUser = recoverySession.adminUsername;
        setRecoverySession(null);
        setUsername(recoveredUser);
        setPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        resetFailedLogins(`admin:${recoveredUser.trim().toLowerCase()}`);
        setSuccessMessage('تم تحديث كلمة مرور المدير بنجاح! يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.');
      } else {
        setErrorMessage(res.error || 'تعذر تحديث كلمة المرور.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || ar.common.errorOccurred);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanUser = username.trim().toLowerCase();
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
      className="min-h-dvh pt-safe pb-safe bg-[#F4F6FB] flex flex-col items-center justify-between p-4 sm:p-6"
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

          {/* Error / Success Banners */}
          {errorMessage && (
            <div className="mb-5 p-3.5 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-5 p-3.5 rounded-2xl bg-[#E8F6EE] text-[#115332] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {isAdminMode && recoverySession ? (
            /* Reset Password Form after Google Verification */
            <form onSubmit={handleConfirmResetPassword} className="space-y-4" autoComplete="off">
              <div className="p-3.5 rounded-2xl bg-[#F2EBF7] text-[#4A2766] text-xs space-y-1">
                <p className="font-bold inline-flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-[#7C4BA0]" />
                  <span>تم التحقق عبر Google بنجاح</span>
                </p>
                <p className="text-[11px] opacity-85" dir="ltr">
                  {recoverySession.verifiedEmail}
                </p>
                <p className="text-[11px]">
                  الحساب: <span className="font-bold">{recoverySession.adminUsername}</span>
                </p>
              </div>

              <div>
                <label
                  htmlFor="reset-new-password"
                  className="block text-xs font-bold text-[#334155] mb-1.5"
                >
                  كلمة المرور الجديدة *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reset-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="6 أحرف أو أرقام على الأقل"
                    className="surface-input w-full pl-10 pr-10 py-3 text-sm text-[#162033]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(prev => !prev)}
                    aria-label={showNewPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7C8AA0] hover:text-[#162033] p-1 rounded-lg transition-colors cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-xs font-bold text-[#334155] mb-1.5"
                >
                  تأكيد كلمة المرور الجديدة *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reset-confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={e => setConfirmNewPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="أعد كتابة كلمة المرور الجديدة"
                    className="surface-input w-full pl-3 pr-10 py-3 text-sm text-[#162033]"
                  />
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <Button
                  type="submit"
                  variant="purple"
                  size="lg"
                  loading={isSubmitting}
                  icon={CheckCircle2}
                  className="w-full"
                >
                  حفظ كلمة المرور الجديدة
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoverySession(null);
                    setErrorMessage('');
                  }}
                  className="w-full h-10 rounded-xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#4B5870] text-xs font-bold transition-colors cursor-pointer"
                >
                  إلغاء والعودة
                </button>
              </div>
            </form>
          ) : (
            /* Username & Password Form */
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

              <div className="pt-2 space-y-2.5">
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

                {isAdminMode && onRecoverAdminWithGoogle && (
                  <button
                    type="button"
                    onClick={handleStartGoogleRecovery}
                    disabled={isRecoveringGoogle}
                    className="w-full h-11 rounded-2xl bg-[#EEF2F8] hover:bg-[#E2EAF4] text-[#4B5870] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer select-none disabled:opacity-60"
                  >
                    <Mail className="w-4 h-4 text-[#7C4BA0]" />
                    <span>
                      {isRecoveringGoogle
                        ? 'جاري التحقق عبر Google...'
                        : 'نسيت كلمة المرور؟ استعادة عبر حساب Google'}
                    </span>
                  </button>
                )}
              </div>
            </form>
          )}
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
