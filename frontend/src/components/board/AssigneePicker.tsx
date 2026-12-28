import { useState } from 'react';
import { Check, ChevronsUpDown, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { PersonAvatar } from '@/components/PersonAvatar';
import { cn } from '@/lib/utils';
import type { ProjectPerson } from '@/types/project';

type Props = {
  id?: string;
  people: ProjectPerson[];
  value: ProjectPerson | null;
  disabled?: boolean;
  onChange: (userId: string | null) => void;
};

/** Searchable list of the project's members, plus "Unassigned". */
export function AssigneePicker({ id, people, value, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);

  const choose = (userId: string | null) => {
    setOpen(false);
    if (userId !== (value?.userId ?? null)) onChange(userId);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" size="sm" role="combobox" aria-expanded={open} disabled={disabled} className="w-full justify-between font-normal">
          {value ? (
            <span className="flex min-w-0 items-center gap-2">
              <PersonAvatar name={value.name} avatarUrl={value.avatarUrl} size="sm" />
              <span className="truncate">{value.name}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Unassigned</span>
          )}
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search people…" />
          <CommandList>
            <CommandEmpty>No project member found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="unassigned" onSelect={() => choose(null)}>
                <UserX className="text-muted-foreground" />
                Unassigned
                <Check className={cn('ml-auto', value ? 'opacity-0' : 'opacity-100')} />
              </CommandItem>
              {people.map((p) => (
                <CommandItem key={p.userId} value={`${p.name} ${p.email}`} onSelect={() => choose(p.userId)}>
                  <PersonAvatar name={p.name} avatarUrl={p.avatarUrl} size="sm" />
                  <span className="truncate">{p.name}</span>
                  <Check className={cn('ml-auto', value?.userId === p.userId ? 'opacity-100' : 'opacity-0')} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
