import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * How much the logo moves on its own (hover effects work at every level):
 * - still: no idle motion. Use it next to work (sidebar, headers).
 * - calm: sparkles twinkle and a light sweep slowly circles the orbit.
 * - lively: also floats and sweeps more often. For hero spots such as the landing page.
 */
export type LogoMotion = 'still' | 'calm' | 'lively';

type LogoProps = {
  /** Diameter in pixels. */
  size?: number;
  /** Adds a soft, breathing halo behind the logo (for large, hero-style placements). */
  glow?: boolean;
  motion?: LogoMotion;
  /** Plays a short entrance: the orbit swings in, then the play mark and sparkles pop. */
  intro?: boolean;
  className?: string;
};

/**
 * The DevTrack logo: a play mark inside an orbit, with two sparkles, on a rounded tile that is
 * white in light mode and near-black in dark mode.
 * The colours are fixed brand colours (blue to violet, with gold-pink sparkles), so the logo
 * looks the same whatever accent is chosen in Settings. Animations live in index.css (.dt-logo).
 */
export function Logo({ size = 32, glow = false, motion = 'still', intro = false, className }: LogoProps) {
  return (
    <span
      className={cn('dt-logo', className)}
      data-motion={motion}
      data-intro={intro || undefined}
      style={{ width: size, height: size }}
    >
      {glow && <span className="dt-logo-halo" aria-hidden="true" />}
      <span
        className={cn(
          // A small app-icon tile: white on light, near-black with a hairline edge on dark.
          'dt-logo-badge size-full overflow-hidden rounded-[28%] bg-white ring-1 ring-black/[0.07] ring-inset dark:bg-[#16171a] dark:ring-white/10',
          glow && 'shadow-[0_14px_40px_-16px_rgb(79_70_229/0.35)]',
        )}
      >
        <LogoArt inset className="size-full" />
      </span>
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

/*
 * The drawing, on a 100 x 100 grid. The orbit is a crescent (an ellipse minus a smaller,
 * offset ellipse) tilted by -22 degrees. Its back half is hidden behind the play mark and its
 * front half crosses in front of it, each with a small gap so the parts read separately.
 * index.html (splash) and public/favicon.svg carry copies of this markup; keep them in step.
 */
const TRIANGLE = 'M29.5 29L29.5 63L64 46Z';
const HOLE = 'M38 40L38 54.5L52 47.2Z';
const ORBIT = 'translate(49 51) rotate(-22)';

function sparkle(cx: number, cy: number, r: number) {
  const q = `${cx} ${cy}`;
  return `M${cx} ${cy - r}Q${q} ${cx + r} ${cy}Q${q} ${cx} ${cy + r}Q${q} ${cx - r} ${cy}Q${q} ${cx} ${cy - r}Z`;
}

/** The bare logo drawing (no badge). `inset` shrinks it a little to sit inside a circle. */
export function LogoArt({ inset = false, className }: { inset?: boolean; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = (name: string) => `url(#${name}${id})`;

  const orbitShape = (outer: string, inner: string) => (
    <>
      <ellipse rx="39" ry="15" fill={outer} />
      <ellipse cx="-2.5" cy="-3" rx="36.5" ry="12.5" fill={inner} />
    </>
  );
  const orbitPaint = (
    <>
      <rect width="100" height="100" fill={ref('ring')} />
      <g transform={ORBIT}>
        <ellipse
          className="dt-logo-sheen"
          cx="-1"
          cy="-1"
          rx="37.5"
          ry="13.5"
          pathLength={100}
          fill="none"
          stroke="#fff"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="12 88"
          strokeOpacity="0"
        />
      </g>
    </>
  );

  return (
    <svg viewBox="0 0 100 100" className={cn('dt-logo-svg', className)} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`tri${id}`} gradientUnits="userSpaceOnUse" x1="25" y1="24" x2="68" y2="66">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="0.55" stopColor="#5b5bf0" />
          <stop offset="1" stopColor="#9b4de8" />
        </linearGradient>
        <linearGradient id={`ring${id}`} gradientUnits="userSpaceOnUse" x1="10" y1="62" x2="90" y2="34">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="0.45" stopColor="#6d6af5" />
          <stop offset="0.75" stopColor="#a35cf2" />
          <stop offset="1" stopColor="#ec4899" />
        </linearGradient>
        <linearGradient id={`spark${id}`} gradientUnits="userSpaceOnUse" x1="72" y1="10" x2="94" y2="34">
          <stop offset="0" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#ec4899" />
        </linearGradient>
        {/* The half of the orbit that passes in front of the play mark. */}
        <clipPath id={`front${id}`}>
          <rect transform={ORBIT} x="-50" y="-1" width="100" height="31" />
        </clipPath>
        <mask id={`triMask${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect width="100" height="100" fill="#fff" />
          <g clipPath={ref('front')}>
            <ellipse transform={ORBIT} rx="41.5" ry="17.5" fill="#000" />
          </g>
          <ellipse transform={ORBIT} cx="-2.5" cy="-3" rx="34" ry="10" fill="#fff" />
          <path d={HOLE} fill="#000" stroke="#000" strokeWidth="3" strokeLinejoin="round" />
        </mask>
        <mask id={`back${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <g transform={ORBIT}>{orbitShape('#fff', '#000')}</g>
          <path d={TRIANGLE} fill="#000" stroke="#000" strokeWidth="13" strokeLinejoin="round" />
        </mask>
        <mask id={`orbit${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <g transform={ORBIT}>{orbitShape('#fff', '#000')}</g>
        </mask>
      </defs>
      <g transform={inset ? 'translate(50 50) scale(0.98) translate(-52.5 -45.5)' : undefined}>
        <g className="dt-logo-orbit">
          <g mask={ref('back')}>{orbitPaint}</g>
        </g>
        <path
          className="dt-logo-play"
          d={TRIANGLE}
          fill={ref('tri')}
          stroke={ref('tri')}
          strokeWidth="8"
          strokeLinejoin="round"
          mask={ref('triMask')}
        />
        <g className="dt-logo-orbit">
          <g clipPath={ref('front')}>
            <g mask={ref('orbit')}>{orbitPaint}</g>
          </g>
        </g>
        <path className="dt-logo-spark" d={sparkle(79, 18, 7.5)} fill={ref('spark')} />
        <path className="dt-logo-spark dt-logo-spark-b" d={sparkle(89.5, 29, 4.2)} fill={ref('spark')} />
      </g>
    </svg>
  );
}
