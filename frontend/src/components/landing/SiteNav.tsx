import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChartPie, ChevronDown, GitPullRequestArrow, Menu, Moon, Search, SquareKanban, Sun, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { LogoWithName } from '@/components/Logo';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import { scrollToSection } from './inView';

const REPO = 'https://github.com/riteshkichmbare/DevTrack';

const PRODUCT: { id: string; icon: LucideIcon; title: string; text: string }[] = [
  { id: 'boards', icon: SquareKanban, title: 'Boards', text: 'Plan and move work, from Backlog to Done' },
  { id: 'github', icon: GitPullRequestArrow, title: 'GitHub', text: 'Pull requests linked to the tasks they finish' },
  { id: 'insights', icon: ChartPie, title: 'Insights', text: 'Progress and workload, updated as you go' },
  { id: 'search', icon: Search, title: 'Search', text: 'Jump to any task with Ctrl K' },
];

const LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How it works' },
];

/** The site's top bar: sticky, translucent once you scroll, with a Product menu and a phone menu. */
export function SiteNav() {
  const { isLoggedIn } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /** On the landing page: scroll there. Elsewhere: open the landing page at that section. */
  const goTo = (id: string) => (e: MouseEvent) => {
    e.preventDefault();
    setMobileOpen(false);
    if (pathname === '/') scrollToSection(id);
    else navigate(`/#${id}`);
  };

  return (
    <header
      className={cn(
        'sticky top-0 z-30 border-b transition-[background-color,border-color] duration-300',
        scrolled ? 'border-border bg-background/75 backdrop-blur-xl' : 'border-transparent bg-transparent',
      )}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
        <Link to="/" aria-label="DevTrack home" className="shrink-0">
          <LogoWithName size={24} />
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 text-sm md:flex">
          <ProductMenu onPick={goTo} />
          {LINKS.map((l) => (
            <a key={l.id} href={`/#${l.id}`} onClick={goTo(l.id)} className="rounded-md px-2.5 py-1.5 text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </a>
          ))}
          <a
            href={`${REPO}/blob/main/docs/api.md`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md px-2.5 py-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            Docs
          </a>
        </nav>

        <div className="ml-auto flex items-center gap-1.5 md:ml-0">
          {isLoggedIn ? (
            <Button asChild size="sm">
              <Link to="/app">Open DevTrack</Link>
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
                <Link to="/login">Log in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to="/register">Sign up</Link>
              </Button>
            </>
          )}
          <ThemeToggle />
          <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
            <Menu />
          </Button>
        </div>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="w-72 gap-1 p-4" aria-describedby={undefined}>
          <SheetTitle className="px-2 pb-2 text-sm text-muted-foreground">Menu</SheetTitle>
          {PRODUCT.map((p) => (
            <a key={p.id} href={`/#${p.id}`} onClick={goTo(p.id)} className="flex items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-accent">
              <p.icon className="size-4 text-muted-foreground" aria-hidden />
              {p.title}
            </a>
          ))}
          <div className="my-2 border-t" />
          {LINKS.map((l) => (
            <a key={l.id} href={`/#${l.id}`} onClick={goTo(l.id)} className="rounded-md px-2 py-2 text-sm hover:bg-accent">
              {l.label}
            </a>
          ))}
          <a href={`${REPO}/blob/main/docs/api.md`} target="_blank" rel="noreferrer" className="rounded-md px-2 py-2 text-sm hover:bg-accent">
            Docs
          </a>
          {!isLoggedIn && (
            <Link to="/login" onClick={() => setMobileOpen(false)} className="rounded-md px-2 py-2 text-sm hover:bg-accent">
              Log in
            </Link>
          )}
        </SheetContent>
      </Sheet>
    </header>
  );
}

/** "Product" with a panel of the four areas. Opens on hover or click; Escape and leaving close it. */
function ProductMenu({ onPick }: { onPick: (id: string) => (e: MouseEvent) => void }) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: PointerEvent) => !wrapRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const show = () => {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const hide = () => {
    closeTimer.current = window.setTimeout(() => setOpen(false), 120);
  };

  return (
    <div ref={wrapRef} className="relative" onMouseEnter={show} onMouseLeave={hide}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 transition-colors hover:text-foreground',
          open ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        Product
        <ChevronDown className={cn('size-3.5 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      <div
        className={cn(
          'absolute top-full left-0 pt-2 transition-[opacity,transform] duration-150',
          open ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-1 opacity-0',
        )}
      >
        <div className="grid w-[30rem] grid-cols-2 gap-1 rounded-xl border bg-popover p-2 shadow-2xl shadow-black/30">
          {PRODUCT.map((p) => (
            <a
              key={p.id}
              href={`/#${p.id}`}
              onClick={(e) => {
                setOpen(false);
                onPick(p.id)(e);
              }}
              className="group flex gap-3 rounded-lg p-2.5 transition-colors hover:bg-accent"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground transition-colors group-hover:text-foreground">
                <p.icon className="size-4" aria-hidden />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-medium text-foreground">{p.title}</span>
                <span className="text-xs leading-snug text-muted-foreground">{p.text}</span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Switches between light and dark; the icon shows the mode you would switch to. */
function ThemeToggle() {
  const { resolvedMode, setTheme } = useTheme();
  const dark = resolvedMode === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={() => setTheme({ mode: dark ? 'light' : 'dark' })}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
