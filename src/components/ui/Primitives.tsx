import React, { useEffect, useRef } from 'react';
import { X, Upload, Paperclip, CheckCircle2, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import {
  DIVISION_CODE_TO_NAME,
  toDivisionCode,
  type DivisionCode,
  type DivisionName,
  type FileAttachment,
} from '../../types/erpnext';
import type { ToastMessage } from '../../context/AppSessionContext';

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

const TONE_MAP: Record<StatusTone, { dot: string; text: string; bg: string; border: string }> = {
  neutral: { dot: 'bg-zinc-400', text: 'text-zinc-700', bg: 'bg-zinc-100', border: 'border-zinc-200' },
  success: { dot: 'bg-green-600', text: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
  warning: { dot: 'bg-amber-500', text: 'text-amber-800', bg: 'bg-amber-50', border: 'border-amber-200' },
  danger: { dot: 'bg-[#B3121F]', text: 'text-[#B3121F]', bg: 'bg-red-50', border: 'border-red-200' },
  info: { dot: 'bg-blue-600', text: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  brand: { dot: 'bg-[#B3121F]', text: 'text-[#B3121F]', bg: 'bg-red-50', border: 'border-red-200' },
};

/** Restrained inline status indicator (crisp dot + label, never loud neon pill clutter) */
export function StatusIndicator({ label, tone = 'neutral' }: { label: string; tone?: StatusTone }) {
  const c = TONE_MAP[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.dot}`} />
      <span>{label}</span>
    </span>
  );
}

/** Compact square-ish status chip for document headers & modal summaries */
export function StatusTag({ label, tone = 'neutral' }: { label: string; tone?: StatusTone }) {
  const c = TONE_MAP[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${c.bg} ${c.border} ${c.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.dot}`} />
      {label}
    </span>
  );
}

/** Red-outline PASCO division code chip */
export function DivisionText({
  code,
  full = false,
  className = '',
}: {
  code?: DivisionCode | DivisionName | 'All' | 'ALL' | string;
  full?: boolean;
  className?: string;
}) {
  const resolved = toDivisionCode(code);
  if (resolved === 'ALL') {
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded border border-zinc-300 text-[10px] font-bold tracking-wider text-zinc-600 uppercase whitespace-nowrap ${className}`}
      >
        ALL
      </span>
    );
  }
  const fullName = DIVISION_CODE_TO_NAME[resolved];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
      <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded border border-[#B3121F]/35 bg-red-50/70 text-[10px] font-bold tracking-wider text-[#B3121F]">
        {resolved}
      </span>
      {full && <span className="text-[12px] text-zinc-700 font-medium">{fullName}</span>}
    </span>
  );
}

/** Clean white PASCO KPI card with 1px #E4E4E7 border and 12px radius */
export function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
  onClick,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'default' | 'urgent' | 'success' | 'warning' | 'info';
  onClick?: () => void;
  icon?: React.ReactNode;
}) {
  const valCls =
    tone === 'urgent'
      ? 'text-[#B3121F]'
      : tone === 'success'
        ? 'text-green-700'
        : tone === 'warning'
          ? 'text-amber-700'
          : tone === 'info'
            ? 'text-blue-700'
            : 'text-zinc-900';

  const borderCls =
    tone === 'urgent'
      ? 'border-red-200 hover:border-[#B3121F]/60'
      : 'border-[#E4E4E7] hover:border-zinc-300';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full bg-white rounded-xl border ${borderCls} p-4 transition-colors flex flex-col justify-between gap-2 ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-medium text-zinc-500 leading-snug">{label}</span>
        {icon && <span className="text-zinc-400 shrink-0">{icon}</span>}
      </div>
      <div className={`text-[22px] leading-tight font-bold tracking-tight amount-num tabular-nums ${valCls}`}>
        {value}
      </div>
      {sub && <div className="text-[11px] text-zinc-500 truncate">{sub}</div>}
    </Tag>
  );
}

/** Standard PASCO Card container */
export function Card({
  children,
  className = '',
  title,
  subtitle,
  action,
  noPad = false,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  noPad?: boolean;
}) {
  return (
    <section className={`bg-white rounded-xl border border-[#E4E4E7] overflow-hidden ${className}`}>
      {(title || action) && (
        <header className="px-4 sm:px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            {title && <h3 className="text-[14px] font-semibold text-zinc-900 leading-tight">{title}</h3>}
            {subtitle && <p className="text-[12px] text-zinc-500 mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </header>
      )}
      <div className={noPad ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

/** Clean PASCO Page Header inside content area */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap mb-5">
      <div className="min-w-0">
        <h1 className="text-[20px] font-bold text-zinc-900 tracking-tight leading-tight">{title}</h1>
        {subtitle && <p className="text-[13px] text-zinc-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

/** Buttons */
export function Button({
  children,
  variant = 'secondary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'xs' | 'sm' | 'md';
}) {
  const v =
    variant === 'primary'
      ? 'bg-[#B3121F] text-white hover:bg-[#7A0A12] border border-[#B3121F]'
      : variant === 'danger'
        ? 'bg-red-50 text-[#B3121F] hover:bg-red-100 border border-red-200'
        : variant === 'success'
          ? 'bg-green-700 text-white hover:bg-green-800 border border-green-700'
          : variant === 'ghost'
            ? 'bg-transparent text-zinc-700 hover:bg-zinc-100 border border-transparent'
            : variant === 'outline'
              ? 'bg-white text-zinc-700 hover:bg-zinc-50 border border-[#E4E4E7]'
              : 'bg-white text-zinc-800 hover:bg-zinc-50 border border-zinc-300';

  const s =
    size === 'xs'
      ? 'px-2 py-1 text-[11px] rounded-md gap-1'
      : size === 'sm'
        ? 'px-2.5 py-1.5 text-[12px] rounded-lg gap-1.5'
        : 'px-3.5 py-2 text-[13px] rounded-lg gap-1.5';

  return (
    <button
      type={props.type || 'button'}
      {...props}
      className={`inline-flex items-center justify-center font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${v} ${s} ${className}`}
    >
      {children}
    </button>
  );
}

/** Accessible underline sub-tab bar (for secondary page sections only) */
export function SubTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: T; label: string; count?: number }>;
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 border-b border-[#E4E4E7] mb-5 overflow-x-auto">
      {tabs.map((t) => {
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              isActive
                ? 'border-[#B3121F] text-[#B3121F]'
                : 'border-transparent text-zinc-500 hover:text-zinc-900'
            }`}
          >
            <span>{t.label}</span>
            {t.count !== undefined && (
              <span
                className={`text-[11px] px-1.5 py-0.2 rounded-md amount-num ${
                  isActive ? 'bg-red-50 text-[#B3121F]' : 'bg-zinc-100 text-zinc-600'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Right-side Slide-over Drawer */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  width = 'max-w-2xl',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[1px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${width} bg-white h-full shadow-2xl border-l border-[#E4E4E7] flex flex-col`}
      >
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-start justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-zinc-900 leading-tight truncate">{title}</h2>
            {subtitle && <p className="text-[12px] text-zinc-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E4E4E7] bg-zinc-50 flex items-center justify-end gap-2 shrink-0 flex-wrap">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** Centered Modal Dialog */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${maxWidth} bg-white rounded-xl border border-[#E4E4E7] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]`}
      >
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-zinc-900 leading-tight">{title}</h2>
            {subtitle && <p className="text-[12px] text-zinc-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E4E4E7] bg-zinc-50 flex items-center justify-end gap-2 shrink-0 flex-wrap">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** Client-side file attachment picker emitting ERPNext snake_case FileAttachment */
export function FileAttachButton({
  file,
  onAttach,
  uploadedBy,
  label = 'Upload file',
  accept = '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx',
  compact = false,
}: {
  file?: FileAttachment;
  onAttach: (attachment: FileAttachment) => void;
  uploadedBy: string;
  label?: string;
  accept?: string;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    const sizeKb = Math.max(1, Math.round(picked.size / 1024));
    const sizeLabel = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
    const today = new Date().toISOString().slice(0, 10);

    const finalize = (dataUrl?: string) => {
      onAttach({
        name: `FILE-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        file_name: picked.name,
        file_type: picked.type || 'application/octet-stream',
        size_label: sizeLabel,
        uploaded_on: today,
        uploaded_by: uploadedBy,
        data_url: dataUrl,
      });
    };

    if (picked.size <= 450 * 1024) {
      const reader = new FileReader();
      reader.onload = () => finalize(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => finalize(undefined);
      reader.readAsDataURL(picked);
    } else {
      finalize(undefined);
    }
    e.target.value = '';
  };

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <input ref={inputRef} type="file" accept={accept} onChange={handleChange} className="hidden" />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={`inline-flex items-center gap-1.5 border border-[#E4E4E7] bg-white hover:bg-zinc-50 text-zinc-700 font-medium transition-colors cursor-pointer ${
          compact ? 'px-2 py-1 text-[11px] rounded-md' : 'px-2.5 py-1.5 text-[12px] rounded-lg'
        }`}
      >
        <Upload className="w-3.5 h-3.5 text-[#B3121F]" />
        <span>{file ? 'Replace' : label}</span>
      </button>
      {file && (
        <span className="inline-flex items-center gap-1 text-[11px] text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-md max-w-[220px] truncate">
          <Paperclip className="w-3 h-3 shrink-0" />
          <span className="truncate">{file.file_name}</span>
          <span className="text-green-600/80 shrink-0">({file.size_label})</span>
        </span>
      )}
    </div>
  );
}

/** Shared empty state block */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-4 text-center">
      <p className="text-[14px] font-semibold text-zinc-800">{title}</p>
      {description && <p className="text-[12px] text-zinc-500 mt-1 max-w-md mx-auto">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Shared input styling classes */
export const INPUT_CLS =
  'w-full rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-[#B3121F] focus:ring-1 focus:ring-[#B3121F] outline-none transition-colors';

export const SELECT_CLS =
  'w-full rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-[13px] text-zinc-900 focus:border-[#B3121F] focus:ring-1 focus:ring-[#B3121F] outline-none transition-colors';

export const LABEL_CLS = 'block text-[11px] font-semibold text-zinc-600 uppercase tracking-wide mb-1';

/** Toast notification viewport */
export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print">
      {toasts.map((t) => {
        const icon =
          t.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
          ) : t.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#B3121F] shrink-0" />
          ) : t.kind === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
          );
        const border =
          t.kind === 'error'
            ? 'border-red-200'
            : t.kind === 'warning'
              ? 'border-amber-200'
              : t.kind === 'success'
                ? 'border-green-200'
                : 'border-zinc-200';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto bg-white border ${border} shadow-lg rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-zinc-800`}
          >
            <span className="mt-0.5">{icon}</span>
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
