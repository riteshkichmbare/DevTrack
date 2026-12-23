import { NavLink, Outlet } from 'react-router-dom';

const navItems = [
  { to: '/app', label: 'Dashboard' },
  // Projects, Risk Radar, Assistant, Settings... are added as modules are built.
];

export function AppLayout() {
  return (
    <div className="flex min-h-screen">
      <aside className="w-60 shrink-0 border-r border-slate-200 bg-white p-4">
        <div className="mb-6 text-lg font-bold tracking-tight">DevTrack</div>
        <nav className="flex flex-col gap-1 text-sm">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                `rounded-md px-3 py-2 ${isActive ? 'bg-slate-100 font-medium' : 'text-slate-600 hover:bg-slate-50'}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
