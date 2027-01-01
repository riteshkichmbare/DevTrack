import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArrowUpRight, Crown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { toneColor } from '@/lib/colors';
import { formatCount } from '@/lib/format';
import { projectPath } from '@/lib/paths';
import type { Project } from '@/types/project';

/** Progress numbers for the card; left out while they load (the card still works without them). */
export type ProjectCardStats = { total: number; completed: number; open: number };

const MAX_AVATARS = 4;

/** A project at a glance: its colour and key, how far along it is, and who is on it. */
export function ProjectCard({ project, stats }: { orgId: string; project: Project; stats?: ProjectCardStats }) {
  const { orgSlug } = useCurrentOrg();
  const color = toneColor(project.key);
  const pct = stats && stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
  const shown = project.members.slice(0, MAX_AVATARS);
  const extra = project.memberCount - shown.length;

  return (
    <Link
      to={projectPath(orgSlug, project.key)}
      style={{ '--project': color } as CSSProperties}
      className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card p-5 shadow-card transition-[border-color,transform] duration-200 outline-none hover:border-foreground/15 focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* A faint light in the project's colour, in the top corner. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-20 -right-16 size-48 rounded-full opacity-[0.10] blur-3xl transition-opacity duration-300 group-hover:opacity-[0.18]"
        style={{ background: 'var(--project)' }}
      />

      <div className="relative flex items-start justify-between gap-3">
        <span
          className="grid size-10 place-items-center rounded-lg text-[0.7rem] font-semibold tracking-wide"
          style={{
            background: 'color-mix(in oklab, var(--project) 16%, transparent)',
            color: 'color-mix(in oklab, var(--project) 85%, var(--foreground))',
            boxShadow: 'inset 0 0 0 1px color-mix(in oklab, var(--project) 25%, transparent)',
          }}
        >
          {project.key}
        </span>
        <span className="flex items-center gap-2">
          {project.status === 'archived' && (
            <Badge variant="outline" className="gap-1">
              <Archive className="size-3" /> Archived
            </Badge>
          )}
          <ArrowUpRight
            className="size-4 -translate-x-1 translate-y-1 text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100"
            aria-hidden
          />
        </span>
      </div>

      <h2 className="relative mt-4 line-clamp-1 text-[1.05rem] font-semibold tracking-[-0.015em]">{project.name}</h2>
      <p className="relative mt-1 line-clamp-2 min-h-10 text-sm text-muted-foreground">
        {project.description || 'No description yet.'}
      </p>

      <div className="relative mt-5">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-medium tabular-nums">{stats ? `${pct}% done` : ' '}</span>
          <span className="text-muted-foreground tabular-nums">
            {stats ? `${formatCount(stats.completed)} of ${formatCount(stats.total)} tasks` : ''}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-chart-track" role="presentation">
          <div
            className="h-full rounded-full transition-[width] duration-700 ease-out"
            style={{ width: `${pct}%`, background: 'var(--project)' }}
          />
        </div>
      </div>

      <div className="relative mt-5 flex items-center justify-between gap-3 border-t pt-4">
        <div className="flex items-center">
          <div className="flex -space-x-1">
            {shown.map((m) => (
              <PersonAvatar key={m.userId} name={m.name} avatarUrl={m.avatarUrl} size="sm" className="ring-2 ring-card" />
            ))}
          </div>
          {extra > 0 && <span className="ml-2 text-xs text-muted-foreground tabular-nums">+{extra}</span>}
          {project.memberCount === 0 && <span className="text-xs text-muted-foreground">No members yet</span>}
        </div>
        <div className="flex min-w-0 items-center gap-3 text-xs text-muted-foreground">
          {stats && (
            <span className="tabular-nums">
              <span className="font-medium text-foreground">{formatCount(stats.open)}</span> open
            </span>
          )}
          {project.lead && (
            <span className="hidden min-w-0 items-center gap-1 sm:flex" title={`Lead: ${project.lead.name}`}>
              <Crown className="size-3.5 shrink-0 text-amber-500" aria-hidden />
              <span className="truncate">{project.lead.name.split(' ')[0]}</span>
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
