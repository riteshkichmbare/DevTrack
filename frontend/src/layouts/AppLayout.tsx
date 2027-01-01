import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useMatch } from 'react-router-dom';
import { AnimatedOutlet, RouteProgress } from '@/components/PageTransition';
import { ArrowLeft, FolderKanban, LayoutDashboard, Menu, Settings, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { getLastOrgId } from '@/lib/lastOrg';
import { LogoWithName } from '@/components/Logo';
import { UserMenu } from '@/components/UserMenu';
import { NotificationBell } from '@/components/NotificationBell';
import { CommandPalette, CommandPaletteButton } from '@/components/CommandPalette';
import { OrgSwitcher } from '@/components/OrgSwitcher';
import { useProjects } from '@/hooks/useProjects';
import { useOrganizations } from '@/hooks/useOrganizations';
import { boardPath, orgPath } from '@/lib/paths';
import { useAuth } from '@/hooks/useAuth';
import { initials } from '@/lib/initials';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { solidTone } from '@/lib/colors';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex h-[1.9rem] items-center gap-2.5 rounded-md px-2 font-medium transition-colors',
    isActive
      ? 'bg-sidebar-accent text-foreground'
      : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground',
  );

const MAX_SIDEBAR_PROJECTS = 6;

/** Quick links to the organization's active projects, each with its own colour dot. */
function SidebarProjects({ orgId, orgSlug }: { orgId: string; orgSlug: string }) {
  const { data } = useProjects(orgId, { status: 'active', mine: false });
  if (!data || data.length === 0) return null;
  const shown = data.slice(0, MAX_SIDEBAR_PROJECTS);

  return (
    <nav className="flex flex-col gap-px text-sm" aria-labelledby="sidebar-projects">
      <h2 id="sidebar-projects" className="px-2 pb-1 text-xs font-medium text-muted-foreground">
        Boards
      </h2>
      {shown.map((p) => (
        <NavLink key={p.id} to={boardPath(orgSlug, p.key)} className={linkClass}>
          <span className={cn('size-2 shrink-0 rounded-[3px]', solidTone(p.key))} aria-hidden />
          <span className="truncate">{p.name}</span>
        </NavLink>
      ))}
      {data.length > shown.length && (
        <Link to={orgPath(orgSlug, 'projects')} className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          All {data.length} projects
        </Link>
      )}
    </nav>
  );
}

/** Pinned to the bottom of the sidebar: you, linking to My profile (details, personalization, security). */
function ProfileLink() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <NavLink
      to="/app/settings/profile"
      className={({ isActive }) =>
        cn(
          'mt-auto flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors',
          isActive ? 'bg-sidebar-accent' : 'hover:bg-sidebar-accent/70',
        )
      }
    >
      <Avatar className="size-6">
        {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
        <AvatarFallback className="bg-muted text-[0.65rem] font-medium">{initials(user.name)}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-sm font-medium">{user.name}</span>
        <span className="truncate text-xs text-muted-foreground">My profile</span>
      </span>
    </NavLink>
  );
}

/** Logo, organization switcher and navigation: the sidebar on wide screens, a slide-out menu on phones. */
function SidebarContent({ org }: { org: { id: string; slug: string } | undefined }) {
  const orgId = org?.id;
  const { data: orgs } = useOrganizations();
  const lastOrg = orgs?.find((o) => o.id === getLastOrgId());

  // Risk Radar, Assistant... are added here as modules are built.
  const navItems = orgId
    ? [
        { to: orgPath(org!.slug), label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: orgPath(org!.slug, 'projects'), label: 'Projects', icon: FolderKanban, end: false },
        { to: orgPath(org!.slug, 'members'), label: 'Members', icon: Users, end: false },
        { to: orgPath(org!.slug, 'settings'), label: 'Organization', icon: Settings, end: false },
      ]
    : [];

  return (
    <>
      <Link to="/app" className="flex px-2 pt-1" aria-label="DevTrack home">
        <LogoWithName size={22} />
      </Link>
      {/* Outside an organization (My profile), show the one you were last in. */}
      <OrgSwitcher currentOrgId={orgId ?? lastOrg?.id} />
      <nav className="flex flex-col gap-px text-sm" aria-label="Main">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={linkClass}>
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
        {!orgId && lastOrg && (
          <Link to={orgPath(lastOrg.slug)} className={linkClass({ isActive: false })}>
            <ArrowLeft className="size-4" />
            Back to dashboard
          </Link>
        )}
      </nav>
      {org && <SidebarProjects orgId={org.id} orgSlug={org.slug} />}
      <ProfileLink />
    </>
  );
}

export function AppLayout() {
  // The layout sits above the /:orgSlug route, so find the organization from the URL directly.
  const orgSlug = useMatch('/app/:orgSlug/*')?.params.orgSlug?.toLowerCase();
  const { data: orgs } = useOrganizations();
  const currentOrg = orgs?.find((o) => o.slug === orgSlug);
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the phone menu after following a link.
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-3 md:flex">
        <SidebarContent org={currentOrg} />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-64 gap-4 bg-sidebar px-3 py-3" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarContent org={currentOrg} />
        </SheetContent>
      </Sheet>

      <RouteProgress />
      <CommandPalette org={currentOrg} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-12 items-center justify-between border-b bg-background px-4 md:justify-end md:px-6">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
            <Menu />
          </Button>
          <div className="flex items-center gap-1.5">
            <CommandPaletteButton />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main className="flex-1 px-4 py-5 md:px-8 md:py-7">
          <AnimatedOutlet />
        </main>
      </div>
    </div>
  );
}
