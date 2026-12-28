import { Link } from 'react-router-dom';
import { Archive, Crown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { Project } from '@/types/project';

const MAX_AVATARS = 5;

export function ProjectCard({ orgId, project }: { orgId: string; project: Project }) {
  const shown = project.members.slice(0, MAX_AVATARS);
  const hidden = project.memberCount - shown.length;

  return (
    <Link
      to={`/app/o/${orgId}/projects/${project.id}`}
      className="group rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="h-full transition-shadow group-hover:shadow-md">
        <CardHeader className="gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono">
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
          <div className="flex items-center gap-1" aria-label={`${project.memberCount} members`}>
            {shown.map((m) => (
              <PersonAvatar key={m.userId} name={m.name} avatarUrl={m.avatarUrl} />
            ))}
            {hidden > 0 && <span className="pl-1 text-xs text-muted-foreground">+{hidden}</span>}
          </div>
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
