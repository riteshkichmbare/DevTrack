import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AnimatedOutlet, RouteProgress } from '@/components/PageTransition';
import {
  Bell,
  ChevronDown,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Settings,
  ShieldCheck,
  SquareKanban,
  UserRound,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { getLastOrgId } from '@/lib/lastOrg';
import { LogoWithName } from '@/components/Logo';
import { NotificationBell } from '@/components/NotificationBell';
import { CommandPalette, CommandPaletteButton } from '@/components/CommandPalette';
import { OrgSwitcher } from '@/components/OrgSwitcher';
import { useProjects } from '@/hooks/useProjects';
import { useOrganizations } from '@/hooks/useOrganizations';
import { boardPath, orgPath } from '@/lib/paths';
import { useAuth, useLogout } from '@/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { initials } from '@/lib/initials';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { solidTone } from '@/lib/colors';
import { useRealtime } from '@/hooks/useRealtime';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'group/nav flex h-8 items-center gap-2.5 rounded-md px-2 font-medium transition-colors [&>svg]:transition-colors',
    isActive
      ? 'bg-sidebar-accent text-foreground shadow-[inset_0_0_0_1px_rgb(0_0_0/0.04)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.04)] [&>svg]:text-foreground'
      : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground [&>svg]:text-muted-foreground hover:[&>svg]:text-foreground',
  );

const MAX_SIDEBAR_PROJECTS = 6;

const BOARDS_OPEN_KEY = 'devtrack-sidebar-boards-open';

function readBoardsOpen() {
  try {
    return localStorage.getItem(BOARDS_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The organization's active projects as a dropdown: a "Boards" row that opens to show each board
 * with its colour dot. Closed by default; your choice is remembered. While closed, the row is
 * highlighted when you are on one of the boards.
 */
function SidebarBoards({ orgId, orgSlug }: { orgId: string; orgSlug: string }) {
  const { data } = useProjects(orgId, { status: 'active', mine: false });
  const [open, setOpen] = useState(readBoardsOpen);
  const onBoard = useMatch('/app/:orgSlug/projects/:key/board');
  if (!data || data.length === 0) return null;
  const shown = data.slice(0, MAX_SIDEBAR_PROJECTS);

  const toggle = () => {
    setOpen((o) => {
      try {
        localStorage.setItem(BOARDS_OPEN_KEY, o ? '0' : '1');
      } catch {
        // Not remembered, but still toggles for this visit.
      }
      return !o;
    });
  };

  return (
    <nav className="flex flex-col text-sm" aria-label="Boards">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="sidebar-boards-list"
        className={cn(
          'flex h-[1.9rem] w-full items-center gap-2.5 rounded-md px-2 font-medium transition-colors',
          !open && onBoard
            ? 'bg-sidebar-accent text-foreground'
            : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground',
        )}
      >
        <SquareKanban className="size-4" aria-hidden />
        <span className="flex-1 text-left">Boards</span>
        <span className="rounded-full bg-muted px-1.5 text-[0.7rem] leading-4 tabular-nums">{data.length}</span>
        <ChevronDown className={cn('size-3.5 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      <div
        id="sidebar-boards-list"
        className={cn('grid transition-[grid-template-rows] duration-200 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
        inert={!open}
      >
        <div className="overflow-hidden">
          <div className="mt-px ml-[15px] flex flex-col gap-px border-l pl-2">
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
          </div>
        </div>
      </div>
    </nav>
  );
}

const PROFILE_SECTIONS = [
  { tab: null, label: 'My profile', icon: UserRound },
  { tab: 'personalization', label: 'Personalization', icon: Palette },
  { tab: 'notifications', label: 'Notifications', icon: Bell },
  { tab: 'security', label: 'Security', icon: ShieldCheck },
] as const;

/**
 * Pinned to the bottom of the sidebar: you. Opens a menu with the sections of My profile and
 * Log out. Highlighted while you are on My profile.
 */
function ProfileMenu() {
  const { user } = useAuth();
  const logoutMutation = useLogout();
  const navigate = useNavigate();
  const onProfile = useMatch('/app/settings/profile');
  if (!user) return null;

  const logOut = () =>
    logoutMutation.mutate(undefined, {
      onSuccess: () => toast.success('Logged out'),
      onSettled: () => navigate('/login', { replace: true }),
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'mt-auto flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-sidebar-accent',
          onProfile ? 'bg-sidebar-accent' : 'hover:bg-sidebar-accent/70',
        )}
        aria-label="Open profile menu"
      >
        <Avatar className="size-7">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback className="bg-muted text-[0.65rem] font-medium">{initials(user.name)}</AvatarFallback>
        </Avatar>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-sm font-medium">{user.name}</span>
          <span className="truncate text-xs text-muted-foreground">{user.email}</span>
        </span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={6} className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <Avatar className="size-8">
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="bg-muted text-xs font-medium">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{user.name}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {PROFILE_SECTIONS.map(({ tab, label, icon: Icon }) => (
          <DropdownMenuItem key={label} asChild>
            <Link to={tab ? `/app/settings/profile?tab=${tab}` : '/app/settings/profile'}>
              <Icon />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={logOut} disabled={logoutMutation.isPending}>
          <LogOut />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Logo, organization switcher and navigation: the sidebar on wide screens, a slide-out menu on phones. */
function SidebarContent({ org }: { org: { id: string; slug: string } | undefined }) {
  const { data: orgs } = useOrganizations();
  // Pages outside an organization (My profile) keep the usual menu for the one you were last in.
  const navOrg = org ?? orgs?.find((o) => o.id === getLastOrgId()) ?? orgs?.[0];

  // Risk Radar, Assistant... are added here as modules are built.
  const navItems = navOrg
    ? [
        { to: orgPath(navOrg.slug), label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: orgPath(navOrg.slug, 'projects'), label: 'Projects', icon: FolderKanban, end: false },
        { to: orgPath(navOrg.slug, 'members'), label: 'Team Members', icon: Users, end: false },
        { to: orgPath(navOrg.slug, 'settings'), label: 'Organization', icon: Settings, end: false },
      ]
    : [];

  return (
    <>
      <Link to="/app" className="flex px-2 pt-1.5" aria-label="DevTrack home">
        <LogoWithName size={22} />
      </Link>
      <OrgSwitcher currentOrgId={navOrg?.id} />
      <nav className="flex flex-col gap-px text-sm" aria-label="Main">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={linkClass}>
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      {navOrg && <SidebarBoards orgId={navOrg.id} orgSlug={navOrg.slug} />}
      <ProfileMenu />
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
  const { isLoggedIn } = useAuth();
  useRealtime(isLoggedIn); // live notifications and the connection project pages use
  const scrollRef = useRef<HTMLDivElement>(null);

  // Close the phone menu after following a link, and start each new page at the top.
  useEffect(() => {
    setMenuOpen(false);
    scrollRef.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    // Wide screens: the sidebar sits on the canvas and the page scrolls inside a raised panel.
    // Phones: one ordinary scrolling page under a sticky header.
    <div className="flex min-h-dvh bg-canvas md:h-dvh md:overflow-hidden">
      <aside className="quiet-scroll hidden w-60 shrink-0 flex-col gap-5 overflow-y-auto bg-sidebar px-3 py-3 md:flex">
        <SidebarContent org={currentOrg} />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 gap-5 bg-sidebar px-3 py-3" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarContent org={currentOrg} />
        </SheetContent>
      </Sheet>

      <RouteProgress />
      <CommandPalette org={currentOrg} />
      <div className="flex min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        <div
          ref={scrollRef}
          className="quiet-scroll relative flex min-h-0 flex-1 flex-col bg-background md:overflow-y-auto md:rounded-xl md:border md:shadow-[0_1px_3px_rgb(0_0_0/0.06)] dark:md:shadow-[0_1px_3px_rgb(0_0_0/0.5)]"
        >
          <div className="panel-glow" aria-hidden />
          <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-background/80 px-3 backdrop-blur-xl sm:px-4 md:justify-end md:px-5">
            <div className="flex items-center gap-1 md:hidden">
              <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
                <Menu />
              </Button>
              <Link to="/app" aria-label="DevTrack home" className="flex">
                <LogoWithName size={20} />
              </Link>
            </div>
            <div className="flex items-center gap-1.5">
              <CommandPaletteButton />
              <NotificationBell />
            </div>
          </header>
          <main className="relative flex-1 p-4 sm:p-6 md:p-8">
            <AnimatedOutlet />
          </main>
        </div>
      </div>
    </div>
  );
}
