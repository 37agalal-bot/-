import React, { useState } from 'react';
import {
  ShieldCheck,
  Building,
  User,
  KeyRound,
  AlertCircle,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { calculatePasswordStrength, generateStrongPassword, generateSalt, hashPassword } from '../utils/crypto.ts';
import { Button } from './ui/DesignSystem.tsx';

interface FirstSetupScreenProps {
  onSetupComplete: (businessName: string, adminUsername: string, passwordHash: string, salt: string) => Promise<void>;
}

export const FirstSetupScreen: React.FC<FirstSetupScreenProps> = ({ onSetupComplete }) => {
  const [businessName, setBusinessName] = useState('');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const strength = calculatePasswordStrength(password);

  const handleGeneratePassword = () => {
    const generated = generateStrongPassword(10);
    setPassword(generated);
    setConfirmPassword(generated);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!businessName.trim()) {
      setError('يرجى إدخال اسم المنشأة أو المحل التجاري.');
      return;
    }

    if (!adminUsername.trim() || adminUsername.trim().length < 3) {
      setError('اسم مستخدم المشرف يجب ألا يقل عن 3 أحرف.');
      return;
    }

    if (password.length < 6) {
      setError('كلمة المرور يجب أن لا تقل عن 6 أحرف أو أرقام.');
      return;
    }

    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setIsSubmitting(true);
    try {
      const salt = generateSalt();
      const hash = await hashPassword(password, salt);
      await onSetupComplete(businessName.trim(), adminUsername.trim(), hash, salt);
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء حفظ الإعدادات الأولية.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-dvh pt-safe pb-safe bg-[#F4F6FB] flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="surface-modal max-w-xl w-full p-6 sm:p-10 text-right page-enter">
        {/* Top Header */}
        <div className="text-center pb-6">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#2596C4] flex items-center justify-center text-white shadow-[0_8px_20px_rgba(37,150,196,0.28)] mb-4">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <span className="inline-block text-xs font-bold text-[#1D7AA3] bg-[#E7F4FA] px-3 py-1 rounded-xl">
            التهيئة الأولى للنظام
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#162033] mt-3 tracking-tight">
            مرحباً بك في منظومة الدفتر المحاسبي
          </h1>
          <p className="text-xs sm:text-sm text-[#5B6B84] mt-2 max-w-md mx-auto leading-relaxed">
            للبدء، يرجى إدخال اسم منشأتك وتعيين بيانات حساب المدير العام (المشرف). تظهر هذه الشاشة لمرة واحدة فقط.
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Business Name */}
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              اسم المنشأة أو المحل التجاري *
            </label>
            <div className="relative">
              <Building className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                value={businessName}
                onChange={e => setBusinessName(e.target.value)}
                placeholder="مثال: مؤسسة الأمانة للتجارة والتوزيع"
                className="surface-input w-full pl-3 pr-10 py-3 text-sm font-bold text-[#162033]"
              />
            </div>
          </div>

          {/* Admin Username */}
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              اسم مستخدم المشرف *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                value={adminUsername}
                onChange={e => setAdminUsername(e.target.value)}
                placeholder="admin"
                className="surface-input w-full pl-3 pr-10 py-3 text-sm font-semibold text-[#162033] num-tabular"
              />
            </div>
            <p className="text-[11px] text-[#7C8AA0] mt-1.5">
              هذا الحساب يمتلك الصلاحيات الإدارية الكاملة لإدارة المبيعات والعملاء واليومية.
            </p>
          </div>

          {/* Password with Strength Indicator */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-[#334155]">
                كلمة مرور المشرف *
              </label>
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="text-xs text-[#6B3F8D] bg-[#F2EBF7] hover:bg-[#E8DDF1] px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>توليد كلمة مرور قوية</span>
              </button>
            </div>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="surface-input w-full pl-3 pr-10 py-3 text-sm text-[#162033] num-tabular"
              />
            </div>

            {password && (
              <div className="mt-2.5 p-3 rounded-xl bg-[#F4F6FB] space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#5B6B84] font-semibold">قوة كلمة المرور:</span>
                  <span className={`font-bold ${strength.color}`}>{strength.label}</span>
                </div>
                <div className="h-1.5 w-full bg-[#E3EAF5] rounded-full overflow-hidden flex gap-1">
                  {[1, 2, 3, 4].map(step => (
                    <div
                      key={step}
                      className={`h-full flex-1 rounded-full transition-all ${
                        strength.score >= step
                          ? strength.score === 1
                            ? 'bg-[#C43D4B]'
                            : strength.score === 2
                            ? 'bg-[#D97706]'
                            : strength.score === 3
                            ? 'bg-[#2596C4]'
                            : 'bg-[#16834D]'
                          : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              تأكيد كلمة المرور *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#7C8AA0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="أعد إدخال كلمة المرور"
                className="surface-input w-full pl-3 pr-10 py-3 text-sm text-[#162033] num-tabular"
              />
            </div>
          </div>

          {/* Submit */}
          <div className="pt-3">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              icon={ArrowLeft}
              className="w-full"
            >
              حفظ وبدء تشغيل النظام
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
