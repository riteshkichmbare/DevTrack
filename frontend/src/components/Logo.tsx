import { cn } from '@/lib/utils';

type LogoProps = {
  /** Diameter in pixels. */
  size?: number;
  /** Adds a soft purple glow (for large, hero-style placements). */
  glow?: boolean;
  className?: string;
};

/**
 * The DevTrack logo in a circle. The source image has white padding around the mark,
 * so it is zoomed in slightly to fill the circle.
 */
export function Logo({ size = 32, glow = false, className }: LogoProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-violet-200',
        glow ? 'shadow-[0_0_0_6px_rgb(237_233_254),0_12px_40px_-8px_rgb(124_58_237/0.45)]' : 'shadow-sm',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <img src="/logo.jpg" alt="" aria-hidden="true" className="size-full scale-[1.12] object-cover" draggable={false} />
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
