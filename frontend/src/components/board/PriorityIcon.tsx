import { cn } from '@/lib/utils';
import { PRIORITY_LABELS } from '@/lib/tasks';
import type { TaskPriority } from '@/types/task';

const LEVEL: Record<Exclude<TaskPriority, 'urgent'>, number> = { low: 1, medium: 2, high: 3 };

/**
 * Priority as a small glyph instead of a coloured pill: signal bars (low 1, medium 2, high 3 filled)
 * and a filled square with "!" for urgent, the one that should catch the eye.
 */
export function PriorityIcon({ priority, className }: { priority: TaskPriority; className?: string }) {
  const label = `${PRIORITY_LABELS[priority]} priority`;
  if (priority === 'urgent') {
    return (
      <svg viewBox="0 0 16 16" className={cn('size-3.5 shrink-0 text-orange-500 dark:text-orange-400', className)} role="img" aria-label={label}>
        <title>{label}</title>
        <rect x="1" y="1" width="14" height="14" rx="3.5" fill="currentColor" />
        <rect x="7.1" y="4" width="1.8" height="5.2" rx="0.9" className="fill-white dark:fill-[#0b0c0e]" />
        <circle cx="8" cy="11.4" r="1.05" className="fill-white dark:fill-[#0b0c0e]" />
      </svg>
    );
  }
  const level = LEVEL[priority];
  return (
    <svg viewBox="0 0 16 16" className={cn('size-3.5 shrink-0 text-foreground/80', className)} role="img" aria-label={label}>
      <title>{label}</title>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={2 + i * 4.6}
          y={10 - i * 3.5}
          width="2.8"
          height={4 + i * 3.5}
          rx="0.9"
          fill="currentColor"
          opacity={i < level ? 1 : 0.25}
        />
      ))}
    </svg>
  );
}
