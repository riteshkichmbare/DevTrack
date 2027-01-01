import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select';
import { hasFilters, readFilters, VIEW_LABELS, withFilter, withoutFilters } from '@/lib/boardFilters';
import { PRIORITY_LABELS } from '@/lib/tasks';
import type { ProjectPerson } from '@/types/project';
import { TASK_PRIORITIES } from '@/types/task';

const ANY = '__any';

type Props = { people: ProjectPerson[]; labels: string[] };

/** Search and filters above the board. Everything is stored in the URL. */
export function BoardFilters({ people, labels }: Props) {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const [search, setSearch] = useState(filters.q);

  // Typing updates the URL after a short pause, not on every key.
  useEffect(() => {
    if (search.trim() === filters.q) return;
    const id = setTimeout(() => setParams((p) => withFilter(p, 'q', search.trim() || null), { replace: true }), 250);
    return () => clearTimeout(id);
  }, [search, filters.q, setParams]);

  // Keep the box in step when the URL changes from elsewhere (Clear filters, back button).
  useEffect(() => {
    setSearch((current) => (current.trim() === filters.q ? current : filters.q));
  }, [filters.q]);

  const set = (key: 'assignee' | 'priority' | 'label', value: string) =>
    setParams((p) => withFilter(p, key, value === ANY ? null : value), { replace: true });

  return (
    <div className="quiet-scroll -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0" role="search" aria-label="Filter tasks">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks"
          aria-label="Search tasks by title or key"
          className="h-8 w-44 pl-8 sm:w-52"
        />
      </div>

      <Select value={filters.assignee ?? ANY} onValueChange={(v) => set('assignee', v)}>
        <SelectTrigger size="sm" aria-label="Filter by assignee">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Anyone</SelectItem>
          <SelectItem value="me">Assigned to me</SelectItem>
          <SelectItem value="none">Unassigned</SelectItem>
          {people.length > 0 && <SelectSeparator />}
          {people.map((p) => (
            <SelectItem key={p.userId} value={p.userId}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.priority ?? ANY} onValueChange={(v) => set('priority', v)}>
        <SelectTrigger size="sm" aria-label="Filter by priority">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Any priority</SelectItem>
          {TASK_PRIORITIES.map((p) => (
            <SelectItem key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.label ?? ANY} onValueChange={(v) => set('label', v)} disabled={labels.length === 0 && !filters.label}>
        <SelectTrigger size="sm" aria-label="Filter by label">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Any label</SelectItem>
          {filters.label && !labels.includes(filters.label) && <SelectItem value={filters.label}>{filters.label}</SelectItem>}
          {labels.map((l) => (
            <SelectItem key={l} value={l}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {filters.view && (
        <span className="flex h-8 items-center gap-1 rounded-lg border bg-accent pr-1 pl-2.5 text-sm">
          {VIEW_LABELS[filters.view]}
          <button
            type="button"
            className="rounded p-0.5 hover:bg-background"
            aria-label={`Remove filter: ${VIEW_LABELS[filters.view]}`}
            onClick={() => setParams((p) => withFilter(p, 'view', null), { replace: true })}
          >
            <X className="size-3.5" />
          </button>
        </span>
      )}

      {hasFilters(filters) && (
        <Button variant="ghost" size="sm" onClick={() => setParams((p) => withoutFilters(p), { replace: true })}>
          Clear filters
        </Button>
      )}
    </div>
  );
}
