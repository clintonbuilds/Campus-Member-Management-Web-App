import { useEffect, useState } from 'react';

/** Debounces rapid value changes (e.g., search inputs) to keep typing responsive on low-end devices. */
export function useDebouncedValue<T>(value: T, delayMs: number = 180): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    if (delayMs <= 0) {
      setDebounced(value);
      return;
    }
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
