import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  title: ReactNode;
  description?: ReactNode;
  /** A small line above the title: a date, a back link, a project key. */
  eyebrow?: ReactNode;
  /** Buttons on the right; they drop below the title on narrow screens. */
  actions?: ReactNode;
  className?: string;
};

/** The top of every app page: one consistent title block, so pages read as one product. */
export function PageHeader({ title, description, eyebrow, actions, className }: Props) {
  return (
    <header className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{eyebrow}</div>}
        <h1 className="text-[1.6rem] leading-tight font-semibold tracking-[-0.03em] text-balance sm:text-[1.85rem]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[0.95rem] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
