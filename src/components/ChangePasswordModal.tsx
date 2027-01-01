import React, { useState } from 'react';
import { KeyRound, AlertCircle, X, Check } from 'lucide-react';
import { Button } from './ui/DesignSystem.tsx';
import { ar } from '../i18n/ar.ts';

interface ChangePasswordModalProps {
  mustChange: boolean;
  onPasswordChange: (newPassword: string) => Promise<void>;
  onClose?: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  mustChange,
  onPasswordChange,
  onClose,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 6) {
      setError(ar.auth.passwordTooShort);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(ar.auth.passwordsMismatch);
      return;
    }

    setIsSubmitting(true);
    try {
      await onPasswordChange(newPassword);
      if (onClose) onClose();
    } catch (err: any) {
      setError(err.message || ar.common.errorOccurred);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/40 backdrop-blur-[2px]"
      dir="rtl"
    >
      <div className="surface-modal max-w-md w-full p-6 sm:p-8 text-right">
        <div className="flex items-start justify-between gap-3 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#F2EBF7] text-[#7C4BA0] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#162033]">
                {mustChange ? ar.auth.mustChangePasswordTitle : 'تغيير كلمة المرور'}
              </h3>
              <p className="text-xs text-[#5B6B84] mt-0.5">
                {mustChange ? ar.auth.mustChangePasswordDesc : 'قم بتعيين كلمة مرور جديدة لحسابك'}
              </p>
            </div>
          </div>
          {!mustChange && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 rounded-xl bg-[#F4F6FB] text-[#5B6B84] hover:bg-[#E7EEF8] hover:text-[#162033] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-2xl bg-[#FCEEEF] text-[#B02E3B] text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              {ar.auth.newPassword}
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              required
              placeholder="لا تقل عن 6 أحرف"
              className="surface-input w-full px-3.5 py-2.5 text-sm text-[#162033]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">
              {ar.auth.confirmPassword}
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              required
              placeholder="أعد إدخال نفس كلمة المرور"
              className="surface-input w-full px-3.5 py-2.5 text-sm text-[#162033]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            {!mustChange && onClose && (
              <Button type="button" variant="secondary" onClick={onClose}>
                {ar.common.cancel}
              </Button>
            )}
            <Button
              type="submit"
              variant="purple"
              loading={isSubmitting}
              icon={Check}
              className="flex-1"
            >
              {ar.auth.changePasswordBtn}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
