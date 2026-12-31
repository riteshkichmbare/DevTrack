import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * How much the logo moves on its own (hover effects work at every level):
 * - still: no idle motion. Use it next to work (sidebar, headers).
 * - calm / lively: the bars drift forward now and then. For error pages and hero spots.
 */
export type LogoMotion = 'still' | 'calm' | 'lively';

type LogoProps = {
  /** Width and height in pixels. */
  size?: number;
  motion?: LogoMotion;
  /** Plays a short entrance: the three bars slide into place one after another. */
  intro?: boolean;
  className?: string;
};

/*
 * The DevTrack mark, on a 24 x 24 grid: a rounded tile with three staggered bars cut out of it,
 * a small timeline of work moving forward. It is drawn in currentColor, so it follows the text
 * colour of the theme. index.html (splash) and public/favicon.svg carry copies; keep them in step.
 */
export const LOGO_BARS = [
  { x: 5, y: 6 },
  { x: 8, y: 10.2 },
  { x: 11, y: 14.4 },
] as const;
export const LOGO_BAR = { width: 8, height: 3.6 };

export function Logo({ size = 32, motion = 'still', intro = false, className }: LogoProps) {
  const id = `dtl${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <span className={cn('dt-logo text-foreground', className)} data-motion={motion} data-intro={intro || undefined} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true" focusable="false">
        <defs>
          <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <rect width="24" height="24" fill="#fff" />
            {LOGO_BARS.map((b, i) => (
              <rect
                key={i}
                className="dt-logo-bar"
                style={{ animationDelay: intro ? `${150 + i * 110}ms` : undefined }}
                x={b.x}
                y={b.y}
                width={LOGO_BAR.width}
                height={LOGO_BAR.height}
                rx={LOGO_BAR.height / 2}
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
