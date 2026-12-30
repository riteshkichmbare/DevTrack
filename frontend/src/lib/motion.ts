import { useEffect, useRef, useState } from 'react';

/** True when the person asked their device for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * False on the first paint, true right after it: render a chart's marks at zero first and let
 * their CSS transitions grow them to the real size. Starts true when motion is reduced.
 */
export function useAppear(): boolean {
  const [on, setOn] = useState(prefersReducedMotion);
  useEffect(() => {
    if (on) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setOn(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [on]);
  return on;
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Counts from the previous value (0 at first) to `target` over `duration` ms, easing out.
 * Jumps straight to the target when motion is reduced.
 */
export function useCountUp(target: number, duration = 900): number {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? target : 0));
  const from = useRef(shown);

  useEffect(() => {
    if (prefersReducedMotion() || from.current === target) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    const begin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const value = Math.round(begin + (target - begin) * easeOutCubic(t));
      setShown(value);
      from.current = value;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}
