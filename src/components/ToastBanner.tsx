import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastNotice {
  type: ToastTone;
  text: string;
}

interface ToastBannerProps {
  notice: ToastNotice | null;
  onDismiss: () => void;
  durationMs?: number;
}

const TONE_STYLES: Record<
  ToastTone,
  {
    border: string;
    strip: string;
    iconBg: string;
    title: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  success: {
    border: 'border-emerald-200/90 dark:border-emerald-500/35',
    strip: 'bg-emerald-500',
    iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
    title: 'Done',
    Icon: CheckCircle2,
  },
  error: {
    border: 'border-rose-200/90 dark:border-rose-500/35',
    strip: 'bg-rose-500',
    iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300',
    title: 'Action needed',
    Icon: AlertCircle,
  },
  warning: {
    border: 'border-amber-200/90 dark:border-amber-500/35',
    strip: 'bg-amber-500',
    iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300',
    title: 'Notice',
    Icon: AlertTriangle,
  },
  info: {
    border: 'border-blue-200/90 dark:border-blue-500/35',
    strip: 'bg-blue-600',
    iconBg: 'bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300',
    title: 'Update',
    Icon: Info,
  },
};

/** Floating auto-dismiss toast for non-blocking admin and self-service feedback. */
export const ToastBanner: React.FC<ToastBannerProps> = ({
  notice,
  onDismiss,
  durationMs = 4500,
}) => {
  useEffect(() => {
    if (!notice || durationMs <= 0) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [notice, durationMs, onDismiss]);

  if (!notice) return null;

  const tone = TONE_STYLES[notice.type] ?? TONE_STYLES.info;
  const Icon = tone.Icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`animate-fade-in-up fixed bottom-20 left-3 right-3 z-[70] mx-auto flex w-auto max-w-md items-start gap-3 overflow-hidden rounded-2xl border bg-white/95 p-3.5 shadow-xl shadow-slate-900/10 backdrop-blur-md dark:bg-slate-900/95 dark:shadow-black/50 sm:left-auto sm:bottom-6 sm:right-6 sm:w-full ${tone.border}`}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${tone.strip}`} aria-hidden="true" />
      <span
        className={`ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.iconBg}`}
      >
        <Icon className="h-4.5 w-4.5" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {tone.title}
        </p>
        <p className="mt-0.5 break-words text-sm font-medium leading-snug text-slate-900 dark:text-slate-100">
          {notice.text}
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="flex min-h-[44px] min-w-[44px] -my-1.5 -mr-1.5 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
