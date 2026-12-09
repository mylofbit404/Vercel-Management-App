import { useEffect, useState } from 'react';

/** Animates a number 0 -> target over ~600ms (ease-out). Instant under prefers-reduced-motion. */
export function useCountUp(target: number, durationMs = 600): number {
  const [value, setValue] = useState<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') { setValue(target); return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return value;
}
