import { cn } from '@/lib/utils';

type LogoProps = {
  /** Diameter in pixels. */
  size?: number;
  /** Adds a soft halo (for large, hero-style placements). */
  glow?: boolean;
  className?: string;
};

/**
 * The DevTrack logo in a circle, filled with the current accent colour (see .logo-mark in
 * index.css), so it changes with Settings > Personalization. The mark has padding around it,
 * so it is zoomed in slightly to fill the circle.
 */
export function Logo({ size = 32, glow = false, className }: LogoProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-border',
        glow ? 'shadow-[0_0_0_6px_var(--color-muted),0_12px_40px_-10px_rgb(23_32_54/0.35)]' : 'shadow-sm',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <span className="logo-mark size-full scale-[1.12]" aria-hidden="true" />
    </span>
  );
}

/** Logo + "DevTrack" name, for headers and the sidebar. */
export function LogoWithName({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <Logo size={size} />
      <span className="text-lg font-bold tracking-tight">DevTrack</span>
    </span>
  );
}
