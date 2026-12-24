import { Link, NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LogoWithName } from '@/components/Logo';
import { UserMenu } from '@/components/UserMenu';

const navItems = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard },
  // Projects, Risk Radar, Assistant, Settings... are added as modules are built.
];

export function AppLayout() {
  return (
    <div className="flex min-h-screen bg-muted/40">
      <aside className="w-60 shrink-0 border-r bg-background p-4">
        <Link to="/app" className="mb-6 flex px-2" aria-label="DevTrack dashboard">
          <LogoWithName size={32} />
        </Link>
        <nav className="flex flex-col gap-1 text-sm">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 transition-colors',
                  isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent/50',
                )
              }
            >
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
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
