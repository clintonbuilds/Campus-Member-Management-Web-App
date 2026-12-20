import React from 'react';

export type StatCardAccent = 'navy' | 'blue' | 'gold' | 'emerald' | 'rose' | 'slate';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accent?: StatCardAccent;
  loading?: boolean;
  onClick?: () => void;
  active?: boolean;
}

const ACCENT_MAP: Record<
  StatCardAccent,
  { iconBox: string; badge: string; ringActive: string }
> = {
  navy: {
    iconBox: 'bg-[#0b1c48]/8 text-[#0b1c48] ring-1 ring-[#0b1c48]/10 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25',
    badge: 'text-[#1e3a8a] dark:text-blue-300',
    ringActive: 'ring-2 ring-[#0b1c48] border-[#0b1c48]/30 dark:ring-blue-400 dark:border-blue-400/40',
  },
  blue: {
    iconBox: 'bg-blue-50 text-blue-600 ring-1 ring-blue-100 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25',
    badge: 'text-blue-700 dark:text-blue-300',
    ringActive: 'ring-2 ring-blue-600 border-blue-200 dark:ring-blue-400 dark:border-blue-400/40',
  },
  gold: {
    iconBox: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/30',
    badge: 'text-amber-700 dark:text-amber-300',
    ringActive: 'ring-2 ring-amber-500 border-amber-300 dark:ring-amber-400 dark:border-amber-400/40',
  },
  emerald: {
    iconBox: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
    badge: 'text-emerald-700 dark:text-emerald-300',
    ringActive: 'ring-2 ring-emerald-600 border-emerald-200 dark:ring-emerald-400 dark:border-emerald-400/40',
  },
  rose: {
    iconBox: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25',
    badge: 'text-rose-700 dark:text-rose-300',
    ringActive: 'ring-2 ring-rose-500 border-rose-200 dark:ring-rose-400 dark:border-rose-400/40',
  },
  slate: {
    iconBox: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    badge: 'text-slate-600 dark:text-slate-400',
    ringActive: 'ring-2 ring-slate-500 border-slate-300 dark:ring-slate-400 dark:border-slate-500',
  },
};

/** Unified KPI summary card with tabular typography and loading skeleton. */
export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  icon,
  accent = 'navy',
  loading = false,
  onClick,
  active = false,
}) => {
  const styles = ACCENT_MAP[accent];
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group relative flex w-full max-w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-xs transition-all duration-200 dark:bg-slate-900/90 dark:shadow-black/25 sm:p-5 ${
        active ? styles.ringActive : 'border-slate-200/80 dark:border-slate-800/90'
      } ${
        onClick
          ? 'min-h-[44px] cursor-pointer hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
          : ''
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 break-words text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${styles.iconBox}`}
        >
          {icon}
        </span>
      </div>

      <div className="mt-3 min-w-0">
        {loading ? (
          <>
            <div className="skeleton-shimmer h-7 w-24 rounded-lg" />
            <div className="skeleton-shimmer mt-2 h-3.5 w-32 rounded" />
          </>
        ) : (
          <>
            <p className="font-display break-words text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50 sm:text-[1.65rem]">
              {value}
            </p>
            {sublabel ? (
              <p className={`mt-1 break-words text-xs font-medium ${styles.badge}`}>{sublabel}</p>
            ) : null}
          </>
        )}
      </div>
    </Wrapper>
  );
};
