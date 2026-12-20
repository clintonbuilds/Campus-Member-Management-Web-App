import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseWindowedItemsOptions {
  initialCount?: number;
  step?: number;
  resetKey?: string | number;
}

/**
 * Windowed slice hook for variable-height card lists and tables.
 * Mounts an initial viewport batch immediately and streams remaining slices
 * automatically via IntersectionObserver as the user scrolls.
 */
export function useWindowedItems<T>(
  items: readonly T[],
  { initialCount = 30, step = 30, resetKey }: UseWindowedItemsOptions = {}
) {
  const [limit, setLimit] = useState(initialCount);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLimit(initialCount);
  }, [initialCount, resetKey]);

  const effectiveLimit = Math.min(items.length, limit);
  const hasMore = effectiveLimit < items.length;

  const visibleItems = useMemo(
    () => (hasMore ? items.slice(0, effectiveLimit) : items),
    [items, effectiveLimit, hasMore]
  );

  const loadMore = useCallback(() => {
    setLimit((prev) => Math.min(items.length, prev + step));
  }, [items.length, step]);

  const showAll = useCallback(() => {
    setLimit(items.length);
  }, [items.length]);

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLimit((prev) => Math.min(items.length, prev + step));
        }
      },
      { rootMargin: '240px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, items.length, step]);

  return {
    visibleItems,
    hasMore,
    remainingCount: Math.max(0, items.length - effectiveLimit),
    totalCount: items.length,
    shownCount: effectiveLimit,
    sentinelRef,
    loadMore,
    showAll,
  };
}
