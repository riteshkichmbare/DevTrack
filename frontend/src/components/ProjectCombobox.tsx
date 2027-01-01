import { useState, type ReactElement, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';

type Option = { id: string; name: string; key: string };

/** Plain substring search on an item's keywords (name and key), so "P07" finds just P07. */
const matchKeywords = (_value: string, search: string, keywords?: string[]) =>
  keywords?.some((k) => k.toLowerCase().includes(search.trim().toLowerCase())) ? 1 : 0;

const ALL = '__all__';

/**
 * A searchable project menu with one "everything" choice on top (All projects, Biggest 5…).
 * `trigger` is the button that opens it; `pickedId` null means the top choice.
 */
export function ProjectCombobox({
  projects,
  pickedId,
  allLabel,
  allIcon,
  hint,
  onChoose,
  trigger,
}: {
  projects: Option[];
  pickedId: string | null;
  allLabel: string;
  allIcon?: ReactNode;
  /** Extra text on the right of a project, such as its progress. */
  hint?: (id: string) => ReactNode;
  onChoose: (id: string | null) => void;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const byName = [...projects].sort((a, b) => a.name.localeCompare(b.name));
  const choose = (id: string | null) => {
    onChoose(id);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <Command filter={matchKeywords}>
          <CommandInput placeholder="Search projects…" />
          <CommandList>
            <CommandEmpty>No project found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value={ALL} keywords={[allLabel]} onSelect={() => choose(null)}>
                <Check className={cn('size-4', pickedId ? 'opacity-0' : 'opacity-100')} />
                {allIcon}
                {allLabel}
              </CommandItem>
            </CommandGroup>
            {byName.length > 0 && (
              <CommandGroup heading={`Projects (${formatCount(byName.length)})`}>
                {byName.map((p) => (
                  <CommandItem key={p.id} value={p.id} keywords={[p.name, p.key]} onSelect={() => choose(p.id)}>
                    <Check className={cn('size-4', pickedId === p.id ? 'opacity-100' : 'opacity-0')} />
                    <span className="min-w-0 flex-1 truncate" title={p.name}>
                      {p.name}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">{p.key}</span>
                    {hint && <span className="w-14 text-right text-xs tabular-nums text-muted-foreground">{hint(p.id)}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
