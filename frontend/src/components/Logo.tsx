import { useId, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/**
 * How much the logo moves on its own (hover effects work at every level):
 * - still: no idle motion. Use it next to work (sidebar, headers).
 * - calm / lively: the lines nudge forward now and then. For error pages and hero spots.
 */
export type LogoMotion = 'still' | 'calm' | 'lively';

type LogoProps = {
  /** Width and height in pixels. */
  size?: number;
  motion?: LogoMotion;
  /** Plays a short entrance: the lines of the D slide in, row by row. */
  intro?: boolean;
  className?: string;
};

/*
 * The DevTrack mark, on a 24 x 24 grid: a rounded tile with a D cut out of it, drawn with
 * staggered rounded lines (a timeline of work moving forward). It is drawn in currentColor, so it
 * follows the text colour of the theme. index.html (splash) and public/favicon.svg carry copies.
 */
export const LOGO_LINE_HEIGHT = 2.2;
export const LOGO_LINES = [
  { x: 6, width: 8, y: 5.2, row: 0 },
  { x: 6, width: 3, y: 8.05, row: 1 },
  { x: 13.6, width: 3.6, y: 8.05, row: 1 },
  { x: 6, width: 3, y: 10.9, row: 2 },
  { x: 14.6, width: 3.4, y: 10.9, row: 2 },
  { x: 6, width: 3, y: 13.75, row: 3 },
  { x: 13.6, width: 3.6, y: 13.75, row: 3 },
  { x: 6, width: 8, y: 16.6, row: 4 },
] as const;

export function Logo({ size = 32, motion = 'still', intro = false, className }: LogoProps) {
  const id = `dtl${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <span className={cn('dt-logo text-foreground', className)} data-motion={motion} data-intro={intro || undefined} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true" focusable="false">
        <defs>
          <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <rect width="24" height="24" fill="#fff" />
            {LOGO_LINES.map((l, i) => (
              <rect
                key={i}
                className="dt-logo-line"
                style={{ '--row': l.row } as CSSProperties}
                x={l.x}
                y={l.y}
                width={l.width}
                height={LOGO_LINE_HEIGHT}
                rx={LOGO_LINE_HEIGHT / 2}
                fill="#000"
              />
            ))}
          </mask>
        </defs>
        <rect width="24" height="24" rx="6" fill="currentColor" mask={`url(#${id})`} />
      </svg>
    </span>
  );
}

/** Logo + "DevTrack" name, for headers and the sidebar. */
export function LogoWithName({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <Logo size={size} />
      <span className="text-[1.05rem] font-semibold tracking-[-0.02em]">DevTrack</span>
    </span>
  );
}
