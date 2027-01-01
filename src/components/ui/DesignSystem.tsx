import React from 'react';
import { Loader2, LucideIcon } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success' | 'purple' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  loading?: boolean;
  children?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2596C4] text-white hover:bg-[#1E7FA7] active:bg-[#1A6F93] focus-visible:bg-[#1E7FA7] shadow-[0_2px_8px_rgba(37,150,196,0.22)]',
  secondary:
    'bg-[#EEF2F8] text-[#162033] hover:bg-[#E2EAF4] active:bg-[#D8E2F0] focus-visible:bg-[#DCE7F4]',
  purple:
    'bg-[#7C4BA0] text-white hover:bg-[#673C87] active:bg-[#583274] focus-visible:bg-[#673C87] shadow-[0_2px_8px_rgba(124,75,160,0.22)]',
  success:
    'bg-[#16834D] text-white hover:bg-[#116B3E] active:bg-[#0D5632] focus-visible:bg-[#116B3E] shadow-[0_2px_8px_rgba(22,131,77,0.20)]',
  danger:
    'bg-[#C43D4B] text-white hover:bg-[#A8303D] active:bg-[#8E2631] focus-visible:bg-[#A8303D] shadow-[0_2px_8px_rgba(196,61,75,0.20)]',
  ghost:
    'bg-transparent text-[#4B5870] hover:bg-[#EEF2F8] hover:text-[#162033] active:bg-[#E2EAF4] focus-visible:bg-[#E2EAF4]',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-xs gap-1.5 rounded-xl',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-sm gap-2 rounded-2xl',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer select-none transition-all duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : Icon ? (
        <Icon className="w-4 h-4 shrink-0" />
      ) : null}
      {children && <span>{children}</span>}
    </button>
  );
};

export type Tone = 'blue' | 'purple' | 'green' | 'red' | 'amber' | 'neutral';

const toneMap: Record<Tone, { iconBg: string; iconInk: string; valueInk: string; chipBg: string }> = {
  blue: {
    iconBg: 'bg-[#E7F4FA]',
    iconInk: 'text-[#1E7FA7]',
    valueInk: 'text-[#0D5473]',
    chipBg: 'bg-[#E7F4FA]',
  },
  purple: {
    iconBg: 'bg-[#F2EBF7]',
    iconInk: 'text-[#7C4BA0]',
    valueInk: 'text-[#4A2766]',
    chipBg: 'bg-[#F2EBF7]',
  },
  green: {
    iconBg: 'bg-[#E8F6EE]',
    iconInk: 'text-[#16834D]',
    valueInk: 'text-[#115332]',
    chipBg: 'bg-[#E8F6EE]',
  },
  red: {
    iconBg: 'bg-[#FCEEEF]',
    iconInk: 'text-[#C43D4B]',
    valueInk: 'text-[#89212C]',
    chipBg: 'bg-[#FCEEEF]',
  },
  amber: {
    iconBg: 'bg-[#FDF5E6]',
    iconInk: 'text-[#9A6512]',
    valueInk: 'text-[#784D0C]',
    chipBg: 'bg-[#FDF5E6]',
  },
  neutral: {
    iconBg: 'bg-[#EEF2F8]',
    iconInk: 'text-[#4B5870]',
    valueInk: 'text-[#162033]',
    chipBg: 'bg-[#EEF2F8]',
  },
};

interface SummaryCardProps {
  label: string;
  value: string;
  sublabel?: string;
  icon: LucideIcon;
  tone?: Tone;
  onClick?: () => void;
}

export const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'blue',
  onClick,
}) => {
  const styles = toneMap[tone];
  const interactive = Boolean(onClick);
  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={onClick}
      className={`surface-card rounded-2xl p-5 text-right w-full select-none transition-all duration-150 ${
        interactive ? 'cursor-pointer hover:-translate-y-0.5 hover:bg-[#FAFBFD] active:scale-[0.99]' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[#6E7E96] truncate">{label}</p>
          <p className={`text-xl sm:text-2xl font-bold mt-2 num-tabular leading-tight truncate ${styles.valueInk}`}>
            {value}
          </p>
        </div>
        <div className={`w-11 h-11 rounded-2xl ${styles.iconBg} ${styles.iconInk} flex items-center justify-center shrink-0`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      {sublabel && (
        <p className="text-xs text-[#6E7E96] mt-3 truncate">{sublabel}</p>
      )}
    </Tag>
  );
};

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  tone?: Tone;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  icon: Icon,
  tone = 'blue',
  actions,
}) => {
  const styles = toneMap[tone];
  return (
    <div className="surface-card rounded-2xl p-5 sm:p-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {Icon && (
            <div className={`w-12 h-12 rounded-2xl ${styles.iconBg} ${styles.iconInk} flex items-center justify-center shrink-0`}>
              <Icon className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#162033] leading-snug truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs sm:text-sm text-[#6E7E96] mt-1 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
};

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  actionLabel?: string;
  actionIcon?: LucideIcon;
  onAction?: () => void;
  tone?: Tone;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  tone = 'blue',
}) => {
  const styles = toneMap[tone];
  return (
    <div className="py-14 px-6 text-center flex flex-col items-center justify-center">
      <div className={`w-14 h-14 rounded-2xl ${styles.iconBg} ${styles.iconInk} flex items-center justify-center mb-4`}>
        <Icon className="w-7 h-7 stroke-[1.75]" />
      </div>
      <p className="text-sm sm:text-base font-bold text-[#162033]">{title}</p>
      {description && (
        <p className="text-xs sm:text-sm text-[#6E7E96] mt-1.5 max-w-sm leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <Button
          variant="primary"
          size="md"
          icon={actionIcon}
          onClick={onAction}
          className="mt-5"
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
};

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  description,
  confirmLabel = 'تأكيد الحذف',
  cancelLabel = 'إلغاء',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#162033]/40 backdrop-blur-[3px]"
      dir="rtl"
      onClick={onCancel}
    >
      <div
        className="surface-modal rounded-3xl max-w-sm w-full p-6 text-right page-enter"
        onClick={e => e.stopPropagation()}
      >
        <h4 className="text-base font-bold text-[#162033]">{title}</h4>
        <p className="text-xs sm:text-sm text-[#4B5870] mt-2 leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-2 mt-6">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={variant} size="sm" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
