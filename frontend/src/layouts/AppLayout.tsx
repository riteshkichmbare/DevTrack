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
    'flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-colors',
    isActive ? 'bg-primary-soft text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );

const MAX_SIDEBAR_PROJECTS = 6;

/** Quick links to the organization's active projects, each with its own colour dot. */
function SidebarProjects({ orgId, orgSlug }: { orgId: string; orgSlug: string }) {
  const { data } = useProjects(orgId, { status: 'active', mine: false });
  if (!data || data.length === 0) return null;
  const shown = data.slice(0, MAX_SIDEBAR_PROJECTS);

  return (
    <nav className="flex flex-col gap-1 text-sm" aria-labelledby="sidebar-projects">
      <h2 id="sidebar-projects" className="px-3 pb-1 text-xs font-semibold text-muted-foreground">
        Boards
      </h2>
      {shown.map((p) => (
        <NavLink key={p.id} to={boardPath(orgSlug, p.key)} className={linkClass}>
          <span className={cn('size-2.5 shrink-0 rounded-full', solidTone(p.key))} aria-hidden />
          <span className="truncate">{p.name}</span>
        </NavLink>
      ))}
      {data.length > shown.length && (
        <Link to={orgPath(orgSlug, 'projects')} className="px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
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
          'mt-auto flex items-center gap-3 rounded-2xl border p-2.5 transition-colors',
          isActive ? 'border-primary/30 bg-primary-soft' : 'border-sidebar-border hover:bg-muted',
        )
      }
    >
      <Avatar>
        {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
        <AvatarFallback className="bg-primary-soft font-semibold text-accent-foreground">{initials(user.name)}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold">{user.name}</span>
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
      <Link to="/app" className="flex px-2 pt-1 pb-2" aria-label="DevTrack home">
        <LogoWithName size={32} />
      </Link>
      {/* Outside an organization (My profile), show the one you were last in. */}
      <OrgSwitcher currentOrgId={orgId ?? lastOrg?.id} />
      <nav className="flex flex-col gap-1 text-sm" aria-label="Main">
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
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-sidebar-border bg-sidebar p-4 md:flex">
        <SidebarContent org={currentOrg} />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 gap-5 bg-sidebar p-4" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarContent org={currentOrg} />
        </SheetContent>
      </Sheet>

      <RouteProgress />
      <CommandPalette org={currentOrg} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border/60 bg-background/85 px-4 backdrop-blur md:justify-end md:px-8">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
            <Menu />
          </Button>
          <div className="flex items-center gap-2">
            <CommandPaletteButton />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8">
          <AnimatedOutlet />
        </main>
      </div>
    </div>
  );
}
