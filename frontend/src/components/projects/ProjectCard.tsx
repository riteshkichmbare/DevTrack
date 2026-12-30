import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { projectPath } from '@/lib/paths';
import { Link } from 'react-router-dom';
import { Archive, Crown, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { solidTone } from '@/lib/colors';
import { cn } from '@/lib/utils';
import type { Project } from '@/types/project';

export function ProjectCard({ project }: { orgId: string; project: Project }) {
  const { orgSlug } = useCurrentOrg();
  return (
    <Link
      to={projectPath(orgSlug, project.key)}
      className="group rounded-2xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="lift h-full group-hover:ring-primary/30">
        <CardHeader className="gap-2">
          <div className="flex items-center gap-2">
            <span className={cn('size-2.5 rounded-full', solidTone(project.key))} aria-hidden />
            <Badge variant="secondary" className="tabular-nums">
              {project.key}
            </Badge>
            {project.status === 'archived' && (
              <Badge variant="outline" className="gap-1">
                <Archive className="size-3" /> Archived
              </Badge>
            )}
          </div>
          <CardTitle className="line-clamp-1 text-lg">{project.name}</CardTitle>
          <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">
            {project.description || 'No description'}
          </p>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Users className="size-3.5" aria-hidden />
            {project.memberCount} {project.memberCount === 1 ? 'member' : 'members'}
          </span>
          {project.lead && (
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <Crown className="size-3.5 shrink-0" />
              <span className="truncate">{project.lead.name}</span>
            </span>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
