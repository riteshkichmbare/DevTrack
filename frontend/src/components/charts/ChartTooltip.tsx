import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Width of an element, kept up to date as it resizes (charts redraw to fit their card). */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * A small card that follows the pointer inside a chart. `x`/`y` are relative to the chart's
 * positioned container; it flips to the left near the right edge so it never leaves the card.
 */
export function ChartTooltip({ x, y, containerWidth, children }: { x: number; y: number; containerWidth: number; children: ReactNode }) {
  const flip = x > containerWidth - 160;
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute z-10 min-w-28 rounded-xl border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg"
      style={{ left: x, top: y, transform: `translate(${flip ? 'calc(-100% - 12px)' : '12px'}, -50%)` }}
    >
      {children}
    </div>
  );
}

/** A colour swatch for legends and tooltips: identity is always also given in text next to it. */
export function Swatch({ color, className = 'size-2.5' }: { color: string; className?: string }) {
  return <span className={`inline-block shrink-0 rounded-[3px] ${className}`} style={{ background: color }} aria-hidden />;
}

export const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));
