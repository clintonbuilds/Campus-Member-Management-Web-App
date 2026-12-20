import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';

interface VirtualScrollListProps<T> {
  items: readonly T[];
  itemHeight: number;
  maxHeight?: number;
  overscan?: number;
  className?: string;
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
}

/**
 * Zero-dependency fixed-height scroll virtualizer for long scrollable lists/pickers.
 * Renders only items within the scroll viewport plus a small overscan buffer.
 */
export function VirtualScrollList<T>({
  items,
  itemHeight,
  maxHeight = 320,
  overscan = 4,
  className = '',
  getKey,
  renderItem,
}: VirtualScrollListProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(maxHeight);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setScrollTop(el.scrollTop);
      });
    };

    const updateHeight = () => {
      const h = el.clientHeight;
      if (h > 0) setViewportHeight(h);
    };

    updateHeight();
    el.addEventListener('scroll', onScroll, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateHeight);
      resizeObserver.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (el && el.scrollTop > items.length * itemHeight) {
      el.scrollTop = 0;
      setScrollTop(0);
    }
  }, [items.length, itemHeight]);

  const totalHeight = items.length * itemHeight;
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / itemHeight));
  const rawStart = Math.floor(scrollTop / itemHeight) - overscan;
  const startIndex = Math.max(0, rawStart);
  const endIndex = Math.min(items.length, startIndex + visibleCount + overscan * 2);

  const visibleSlice = useMemo(
    () => items.slice(startIndex, endIndex),
    [items, startIndex, endIndex]
  );

  return (
    <div
      ref={containerRef}
      style={{ maxHeight: `${maxHeight}px` }}
      className={`overflow-y-auto overscroll-contain ${className}`}
    >
      <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
        <div
          style={{
            transform: `translateY(${startIndex * itemHeight}px)`,
            willChange: 'transform',
          }}
        >
          {visibleSlice.map((item, offset) => {
            const index = startIndex + offset;
            return (
              <div key={getKey(item, index)} style={{ height: `${itemHeight}px` }}>
                {renderItem(item, index)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
