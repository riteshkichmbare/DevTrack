import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * How much the logo moves on its own (hover effects work at every level):
 * - still: no idle motion. Use it next to work (sidebar, headers).
 * - calm / lively: the D nudges forward now and then. For error pages and hero spots.
 */
export type LogoMotion = 'still' | 'calm' | 'lively';

type LogoProps = {
  /** Width and height in pixels. */
  size?: number;
  motion?: LogoMotion;
  /** Plays a short entrance: the D settles into the tile. */
  intro?: boolean;
  className?: string;
};

/*
 * The DevTrack mark, on a 24 x 24 grid: a rounded tile with a geometric D cut out of it.
 * It is drawn in currentColor, so it follows the text colour of the theme.
 * index.html (splash) and public/favicon.svg carry copies; keep them in step.
 */
export const LOGO_D_OUTER = 'M6.25 5.5H11.25A6.5 6.5 0 0 1 11.25 18.5H6.25Z';
export const LOGO_D_INNER = 'M9.45 8.7H11.25A3.3 3.3 0 0 1 11.25 15.3H9.45Z';

export function Logo({ size = 32, motion = 'still', intro = false, className }: LogoProps) {
  const id = `dtl${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <span className={cn('dt-logo text-foreground', className)} data-motion={motion} data-intro={intro || undefined} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true" focusable="false">
        <defs>
          <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <rect width="24" height="24" fill="#fff" />
            <g className="dt-logo-d">
              <path d={LOGO_D_OUTER} fill="#000" />
              <path d={LOGO_D_INNER} fill="#fff" />
            </g>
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
