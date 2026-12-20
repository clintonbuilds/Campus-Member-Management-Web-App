import { RefObject } from 'react';

interface WindowedListFooterProps {
  sentinelRef: RefObject<HTMLDivElement | null>;
  shownCount: number;
  totalCount: number;
  hasMore: boolean;
  onLoadMore: () => void;
  itemLabel?: string;
}

/** Lightweight sentinel + manual fallback control for windowed lists/tables. */
export function WindowedListFooter({
  sentinelRef,
  shownCount,
  totalCount,
  hasMore,
  onLoadMore,
  itemLabel = 'records',
}: WindowedListFooterProps) {
  if (totalCount <= 0 || !hasMore) return null;

  return (
    <div
      ref={sentinelRef}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300"
    >
      <span className="font-medium tabular-nums">
        Showing {shownCount} of {totalCount} {itemLabel}
      </span>
      <button
        type="button"
        onClick={onLoadMore}
        className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 shadow-2xs transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        Load more
      </button>
    </div>
  );
}
