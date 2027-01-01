import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Building2,
  FolderKanban,
  LayoutDashboard,
  Loader2,
  Moon,
  Search,
  Settings,
  Sun,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { useOrganizations } from '@/hooks/useOrganizations';
import { useProjects } from '@/hooks/useProjects';
import { useTheme } from '@/hooks/useTheme';
import { solidTone } from '@/lib/colors';
import { boardPath, orgPath, taskPath } from '@/lib/paths';
import { STATUS_DOT, STATUS_LABELS } from '@/lib/tasks';
import { cn } from '@/lib/utils';
import { searchTasks } from '@/services/tasks';
import type { Organization } from '@/types/organization';

const OPEN_EVENT = 'devtrack:open-palette';
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Opens the palette from anywhere (the header button uses it). */
export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Text the user typed, settled for a moment, so the server is not asked on every key. */
function useSettled(value: string, ms = 150) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return settled;
}

const matches = (query: string, ...texts: string[]) => {
  const q = query.trim().toLowerCase();
  return !q || texts.some((t) => t.toLowerCase().includes(q));
};

type PageItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  keywords?: string;
};

/**
 * Ctrl+K / ⌘K: jump to a task (searched on the server across every project), a board, a page or
 * another organization, or flip the theme. Mounted once in AppLayout.
 */
export function CommandPalette({ org }: { org: Organization | undefined }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const settled = useSettled(query.trim());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  // Start fresh each time it opens.
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const orgId = org?.id ?? '';
  const { data: orgs } = useOrganizations();
  const { data: projects } = useProjects(orgId, {
    status: 'active',
    mine: false,
  });
  const tasks = useQuery({
    queryKey: ['organizations', orgId, 'tasks', 'search', settled],
    queryFn: ({ signal }) => searchTasks(orgId, settled, signal),
    enabled: open && !!orgId && settled.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const { resolvedMode, setTheme } = useTheme();

  const go = useCallback(
    (to: string) => {
      setOpen(false);
      navigate(to);
    },
    [navigate],
  );

  const pages: PageItem[] = useMemo(() => {
    const profile: PageItem = {
      label: 'Profile settings',
      to: '/app/settings/profile',
      icon: UserRound,
      keywords: 'account appearance theme password',
    };
    if (!org) return [profile];
    return [
      {
        label: 'Dashboard',
        to: orgPath(org.slug),
        icon: LayoutDashboard,
        keywords: 'home overview charts',
      },
      {
        label: 'Projects',
        to: orgPath(org.slug, 'projects'),
        icon: FolderKanban,
        keywords: 'all projects',
      },
      {
        label: 'Team Members',
        to: orgPath(org.slug, 'members'),
        icon: Users,
        keywords: 'people team invite',
      },
      {
        label: 'Organization settings',
        to: orgPath(org.slug, 'settings'),
        icon: Settings,
        keywords: 'github email',
      },
      profile,
    ];
  }, [org]);

  const shownPages = pages.filter((p) => matches(query, p.label, p.keywords ?? ''));
  const shownProjects = org ? (projects ?? []).filter((p) => matches(query, p.name, p.key)).slice(0, 6) : [];
  const shownOrgs = (orgs ?? []).filter((o) => o.id !== org?.id && matches(query, o.name, o.slug));
  const themeLabel = resolvedMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  const showTheme = matches(query, themeLabel, 'theme dark light mode');
  const taskHits = settled && query.trim() ? (tasks.data ?? []) : [];
  const searching = !!query.trim() && (tasks.isFetching || settled !== query.trim());

  // The highlighted row. Kept here so it moves to the top when the results change; otherwise
  // cmdk can keep pointing at a row that is gone, and Enter does nothing.
  const itemValues = [
    ...(org ? taskHits.map((t) => `task-${t.id}`) : []),
    ...shownProjects.map((p) => `project-${p.id}`),
    ...shownPages.map((p) => `page-${p.to}`),
    ...shownOrgs.map((o) => `org-${o.id}`),
    ...(showTheme ? ['theme'] : []),
  ];
  const itemsKey = itemValues.join('|');
  const [selected, setSelected] = useState('');
  useEffect(() => {
    setSelected(itemsKey.split('|')[0] ?? '');
  }, [itemsKey]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search DevTrack"
      description="Jump to a task, board, page or organization"
      className="sm:max-w-xl"
    >
      {/* We filter ourselves: tasks come from the server, already matched. */}
      <Command
        shouldFilter={false}
        value={selected}
        onValueChange={setSelected}
        className="**:data-[slot=command-input-wrapper]:h-12"
      >
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={org ? 'Search tasks, boards and pages…  try WEB-12' : 'Search pages…'}
        />
        <CommandList className="max-h-[min(60vh,420px)]">
          <CommandEmpty>
            {searching ? (
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Searching…
              </span>
            ) : (
              <>Nothing matches “{query.trim()}”.</>
            )}
          </CommandEmpty>

          {org && taskHits.length > 0 && (
            <CommandGroup heading="Tasks">
              {taskHits.map((t) => (
                <CommandItem
                  key={t.id}
                  value={`task-${t.id}`}
                  onSelect={() => go(taskPath(org.slug, t.project.key, t.key))}
                >
                  <span className={cn('size-2 shrink-0 rounded-full', STATUS_DOT[t.status])} aria-hidden />
                  <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">{t.key}</span>
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{STATUS_LABELS[t.status]}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {org && shownProjects.length > 0 && (
            <CommandGroup heading="Boards">
              {shownProjects.map((p) => (
                <CommandItem key={p.id} value={`project-${p.id}`} onSelect={() => go(boardPath(org.slug, p.key))}>
                  <span className={cn('size-2.5 shrink-0 rounded-full', solidTone(p.key))} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {shownPages.length > 0 && (
            <CommandGroup heading="Go to">
              {shownPages.map((p) => (
                <CommandItem key={p.to} value={`page-${p.to}`} onSelect={() => go(p.to)}>
                  <p.icon />
                  {p.label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {(shownOrgs.length > 0 || showTheme) && <CommandSeparator />}
          {shownOrgs.length > 0 && (
            <CommandGroup heading="Switch organization">
              {shownOrgs.map((o) => (
                <CommandItem key={o.id} value={`org-${o.id}`} onSelect={() => go(orgPath(o.slug))}>
                  <Building2 />
                  {o.name}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {showTheme && (
            <CommandGroup heading="Appearance">
              <CommandItem
                value="theme"
                onSelect={() => {
                  setTheme({
                    mode: resolvedMode === 'dark' ? 'light' : 'dark',
                  });
                  setOpen(false);
                }}
              >
                {resolvedMode === 'dark' ? <Sun /> : <Moon />}
                {themeLabel}
              </CommandItem>
            </CommandGroup>
          )}
        </CommandList>
        <div className="hidden items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground sm:flex">
          <span>
            <kbd className="font-sans">↑↓</kbd> to move · <kbd className="font-sans">Enter</kbd> to open
          </span>
          <span>
            <kbd className="font-sans">Esc</kbd> to close
          </span>
        </div>
      </Command>
    </CommandDialog>
  );
}

/** The search box in the header: opens the palette and teaches the shortcut. */
export function CommandPaletteButton() {
  return (
    <Button
      variant="outline"
      onClick={openCommandPalette}
      className="h-8 gap-2 px-2.5 font-normal text-muted-foreground sm:w-56 sm:justify-start"
      aria-label="Search (Ctrl+K)"
    >
      <Search />
      <span className="hidden sm:inline">Search…</span>
      <CommandShortcut className="ml-auto hidden rounded-sm border px-1 py-px font-sans text-[10.5px] tracking-normal sm:inline">
        {isMac ? '⌘K' : 'Ctrl K'}
      </CommandShortcut>
    </Button>
  );
}
