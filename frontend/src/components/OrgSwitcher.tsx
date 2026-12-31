import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrganizations } from '@/hooks/useOrganizations';
import { ROLE_LABELS } from '@/lib/permissions';
import { CreateOrganizationDialog } from './CreateOrganizationDialog';

function orgInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || '?';
}

/** Sidebar dropdown: shows the current organization and switches between the user's organizations. */
export function OrgSwitcher({ currentOrgId }: { currentOrgId?: string }) {
  const { data: orgs, isLoading } = useOrganizations();
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);

  if (isLoading) return <Skeleton className="h-8 w-full" />;

  const current = orgs?.find((o) => o.id === currentOrgId);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-sidebar-accent"
          aria-label="Switch organization"
        >
          <span className="flex size-5 shrink-0 items-center justify-center rounded bg-primary text-[0.65rem] font-semibold text-primary-foreground">
            {current ? orgInitial(current.name) : '?'}
          </span>
          <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <span className="truncate font-medium">{current?.name ?? 'Select organization'}</span>
            {current && <span className="shrink-0 text-xs text-muted-foreground">{ROLE_LABELS[current.role]}</span>}
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Organizations</DropdownMenuLabel>
          {orgs?.map((org) => (
            <DropdownMenuItem key={org.id} onSelect={() => navigate(`/app/${org.slug}`)}>
              <span className="flex size-6 shrink-0 items-center justify-center rounded bg-muted text-xs font-semibold">
                {orgInitial(org.name)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{org.name}</span>
                <span className="text-xs text-muted-foreground">{ROLE_LABELS[org.role]}</span>
              </span>
              {org.id === currentOrgId && <Check className="size-4" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setCreateOpen(true)}>
            <Plus />
            Create organization
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateOrganizationDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}
