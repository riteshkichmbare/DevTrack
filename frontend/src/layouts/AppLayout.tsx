import { Link, NavLink, Outlet, useMatch } from 'react-router-dom';
import { ArrowLeft, FolderKanban, LayoutDashboard, Settings, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getLastOrgId } from '@/lib/lastOrg';
import { LogoWithName } from '@/components/Logo';
import { UserMenu } from '@/components/UserMenu';
import { OrgSwitcher } from '@/components/OrgSwitcher';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-2 rounded-md px-3 py-2 transition-colors',
    isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent/50',
  );

export function AppLayout() {
  // The layout sits above the /o/:orgId route, so read the id from the URL directly.
  const orgId = useMatch('/app/o/:orgId/*')?.params.orgId;
  const lastOrgId = getLastOrgId();

  // Projects, Risk Radar, Assistant... are added here as modules are built.
  const navItems = orgId
    ? [
        { to: `/app/o/${orgId}`, label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: `/app/o/${orgId}/projects`, label: 'Projects', icon: FolderKanban, end: false },
        { to: `/app/o/${orgId}/members`, label: 'Members', icon: Users, end: false },
        { to: `/app/o/${orgId}/settings`, label: 'Settings', icon: Settings, end: false },
      ]
    : [];

  return (
    <div className="flex min-h-screen bg-muted/40">
      <aside className="flex w-64 shrink-0 flex-col gap-4 border-r bg-background p-4">
        <Link to="/app" className="flex px-2" aria-label="DevTrack home">
          <LogoWithName size={32} />
        </Link>
        <OrgSwitcher currentOrgId={orgId} />
        <nav className="flex flex-col gap-1 text-sm" aria-label="Main">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass}>
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
          {!orgId && lastOrgId && (
            <Link to={`/app/o/${lastOrgId}`} className={linkClass({ isActive: false })}>
              <ArrowLeft className="size-4" />
              Back to dashboard
            </Link>
          )}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-end border-b bg-background px-6">
          <UserMenu />
        </header>
        <main className="flex-1 p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
