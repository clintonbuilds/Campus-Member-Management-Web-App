import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

interface ThemeToggleProps {
  variant?: 'header' | 'sidebar' | 'hero';
}

/** Accessible light/dark mode switch aligned with APOSA's navy & gold palette. */
export function ThemeToggle({ variant = 'header' }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2.5 text-left text-[13px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <span className="flex items-center gap-2.5">
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-[#1e3a8a]" />
          )}
          <span>{isDark ? 'Light Appearance' : 'Dark Appearance'}</span>
        </span>
        <span
          className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
            isDark ? 'bg-amber-400 justify-end' : 'bg-slate-300 justify-start'
          }`}
        >
          <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
        </span>
      </button>
    );
  }

  if (variant === 'hero') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1.5 text-[11px] font-semibold text-blue-100 transition hover:bg-white/15 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        {isDark ? (
          <Sun className="h-3.5 w-3.5 text-amber-300" />
        ) : (
          <Moon className="h-3.5 w-3.5 text-blue-200" />
        )}
        <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex h-11 w-11 sm:h-9.5 sm:w-9.5 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-[#0b1c48] active:scale-95 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-amber-300 dark:hover:border-amber-400/40 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
