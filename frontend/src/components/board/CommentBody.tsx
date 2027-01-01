import { useAuth } from '@/hooks/useAuth';
import { splitMentions } from '@/lib/mentions';
import { cn } from '@/lib/utils';

/** A comment's text with @mentions shown as highlighted names (yours stands out more). */
export function CommentBody({ body }: { body: string }) {
  const { user: me } = useAuth();
  return (
    <p className="mt-0.5 text-sm whitespace-pre-line break-words">
      {splitMentions(body).map((part, i) =>
        'text' in part ? (
          <span key={i}>{part.text}</span>
        ) : (
          <span
            key={i}
            data-mention={part.userId === me?.id ? 'me' : 'other'}
            className={cn('font-medium text-primary', part.userId === me?.id && 'rounded bg-primary/15 px-1')}
          >
            @{part.name}
          </span>
        ),
      )}
    </p>
  );
}
