import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { ArrowLeft, FolderKanban, LayoutDashboard, Menu, Settings, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { getLastOrgId } from '@/lib/lastOrg';
import { LogoWithName } from '@/components/Logo';
import { UserMenu } from '@/components/UserMenu';
import { NotificationBell } from '@/components/NotificationBell';
import { OrgSwitcher } from '@/components/OrgSwitcher';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-2 rounded-md px-3 py-2 transition-colors',
    isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent/50',
  );

/** Logo, organization switcher and navigation: the sidebar on wide screens, a slide-out menu on phones. */
function SidebarContent({ orgId }: { orgId: string | undefined }) {
  const lastOrgId = getLastOrgId();

  // Risk Radar, Assistant... are added here as modules are built.
  const navItems = orgId
    ? [
        { to: `/app/o/${orgId}`, label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: `/app/o/${orgId}/projects`, label: 'Projects', icon: FolderKanban, end: false },
        { to: `/app/o/${orgId}/members`, label: 'Members', icon: Users, end: false },
        { to: `/app/o/${orgId}/settings`, label: 'Settings', icon: Settings, end: false },
      ]
    : [];

  return (
    <>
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
    </>
  );
}

export function AppLayout() {
  // The layout sits above the /o/:orgId route, so read the id from the URL directly.
  const orgId = useMatch('/app/o/:orgId/*')?.params.orgId;
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the phone menu after following a link.
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="flex min-h-screen bg-muted/40">
      <aside className="hidden w-64 shrink-0 flex-col gap-4 border-r bg-background p-4 md:flex">
        <SidebarContent orgId={orgId} />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 gap-4 p-4" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarContent orgId={orgId} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b bg-background px-4 md:justify-end md:px-6">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
            <Menu />
          </Button>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
