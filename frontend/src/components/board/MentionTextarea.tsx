import { useId, useMemo, useRef, useState, type ComponentProps } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Textarea } from '@/components/ui/textarea';
import { mentionQuery } from '@/lib/mentions';
import { cn } from '@/lib/utils';
import type { ProjectPerson } from '@/types/project';

const MAX_SUGGESTIONS = 6;

type Props = Omit<ComponentProps<typeof Textarea>, 'value' | 'onChange' | 'onSubmit'> & {
  value: string;
  onChange: (value: string) => void;
  /** Project members who can be mentioned. */
  people: ProjectPerson[];
  /** Someone was picked from the list (their `@Name` is now in the text). */
  onPick: (person: ProjectPerson) => void;
  /** Ctrl/⌘ + Enter while the list is closed. */
  onSubmit: () => void;
};

/** People whose name has a word starting with `query` (case-insensitive). */
function matching(people: ProjectPerson[], query: string) {
  const q = query.toLowerCase();
  return people
    .filter((p) => !q || p.name.toLowerCase().split(/\s+/).some((word) => word.startsWith(q)) || p.name.toLowerCase().startsWith(q))
    .slice(0, MAX_SUGGESTIONS);
}

/**
 * A textarea where typing `@` suggests project members: ↑/↓ to move, Enter or Tab to pick, Escape
 * to close the list (the panel around it stays open).
 */
export function MentionTextarea({ value, onChange, people, onPick, onSubmit, className, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [active, setActive] = useState(0);

  const query = mentionQuery(value, caret);
  const open = query !== null && dismissedAt !== query.start;
  const options = useMemo(() => (open && query ? matching(people, query.query) : []), [open, query?.query, people]); // eslint-disable-line react-hooks/exhaustive-deps
  const highlighted = Math.min(active, Math.max(options.length - 1, 0));

  const syncCaret = () => setCaret(ref.current?.selectionStart ?? value.length);

  const pick = (person: ProjectPerson) => {
    if (!query) return;
    const insert = `@${person.name} `;
    const next = value.slice(0, query.start) + insert + value.slice(caret);
    const at = query.start + insert.length;
    onChange(next);
    onPick(person);
    setCaret(at);
    setActive(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(at, at);
    });
  };

  return (
    <div className="relative">
      <Textarea
        {...rest}
        ref={ref}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options.length ? `${listId}-${highlighted}` : undefined}
        // Tells the task panel not to close on Escape while the list is open.
        data-keeps-escape={open ? 'true' : undefined}
        className={className}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setActive(0);
          setDismissedAt(null);
        }}
        onSelect={syncCaret}
        onClick={syncCaret}
        onBlur={() => setDismissedAt(query?.start ?? null)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (!options.length) return;
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive((highlighted + step + options.length) % options.length);
              return;
            }
            if ((e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey && !e.metaKey && options.length) {
              e.preventDefault();
              pick(options[highlighted]!);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setDismissedAt(query!.start);
              return;
            }
          }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Mention a project member"
          className="absolute inset-x-0 bottom-full z-50 mb-1 max-h-60 overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-md"
        >
          {options.length === 0 ? (
            <li className="px-2 py-1.5 text-muted-foreground">No project member matches</li>
          ) : (
            options.map((person, i) => (
              <li
                key={person.userId}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === highlighted}
                // Keep focus in the textarea.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(person)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5',
                  i === highlighted && 'bg-accent text-accent-foreground',
                )}
              >
                <PersonAvatar name={person.name} avatarUrl={person.avatarUrl} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate">{person.name}</span>
                  {/* Two people with the same name: the email tells them apart. */}
                  {options.some((o) => o !== person && o.name === person.name) && (
                    <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
                  )}
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
