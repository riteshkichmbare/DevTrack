import type { ReactNode } from 'react';

type Props = { title: string; description: string; children: ReactNode; footer: ReactNode };

/** The heading, form and footer line of an auth page (inside AuthLayout). */
export function AuthCard({ title, description, children, footer }: Props) {
  return (
    <div className="flex flex-col gap-5 [@media(max-height:760px)]:gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-[1.65rem] leading-tight font-semibold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
      <div className="border-t pt-4 text-center text-sm text-muted-foreground [@media(max-height:760px)]:pt-3">{footer}</div>
    </div>
  );
}
