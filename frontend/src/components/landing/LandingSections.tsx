import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  ChartPie,
  CircleDashed,
  CornerDownLeft,
  GitMerge,
  GitPullRequestArrow,
  Keyboard,
  Megaphone,
  MessageSquare,
  Moon,
  Search,
  ShieldCheck,
  SquareKanban,
  Sun,
  Undo2,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LogoWithName } from '@/components/Logo';
import { AreaTrend, BarList, RadialRings } from '@/components/charts/Charts';
import { useTheme } from '@/hooks/useTheme';
import { prefersReducedMotion, useCountUp } from '@/lib/motion';
import { api } from '@/services/api';
import { cn } from '@/lib/utils';
import { Reveal, useInView } from './inView';

const REPO = 'https://github.com/riteshkichmbare/DevTrack';

/** Everything below the hero: loaded as its own chunk when the visitor scrolls towards it. */
export default function LandingSections() {
  // Arrived with /#section (from another page's navbar): go there once this part exists.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, []);

  return (
    <>
      <Features />
      <GitHubSection />
      <InsightsSection />
      <SearchSection />
      <Steps />
      <ClosingCta />
      <Footer />
    </>
  );
}

function SectionLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Icon className="size-4 text-primary" aria-hidden />
      {children}
    </p>
  );
}

const headingClass = 'text-[2.1rem] leading-[1.1] font-semibold tracking-[-0.035em] text-balance sm:text-[2.6rem]';

// --- Features --------------------------------------------------------------------------------

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: SquareKanban, title: 'Boards that keep up', text: 'Drag tasks across columns, filter by person, priority or label, and open any task without losing your place.' },
  { icon: GitPullRequestArrow, title: 'Linked to GitHub', text: 'Pull requests that mention a task key are linked to it, and the team hears when they merge.' },
  { icon: ChartPie, title: 'Insights at a glance', text: 'Progress, workload per person and two weeks of finished work, always up to date.' },
  { icon: BellRing, title: 'Notified, not nagged', text: 'In-app notifications for assignments, comments and reviews. Email only for what you turn on.' },
  { icon: Megaphone, title: 'Announcements', text: 'One message to the whole organization or a single project team, in the app and by email.' },
  { icon: UsersRound, title: 'Teams and roles', text: 'Owners, admins, project managers and developers, with email invitations.' },
  { icon: Undo2, title: 'Undo anything', text: 'Moved the wrong card or changed a field by mistake? Undo it from the toast in one click.' },
  { icon: Keyboard, title: 'Keyboard first', text: 'Ctrl K to jump anywhere, Enter to open, Esc to close. Your hands stay on the keys.' },
  { icon: ShieldCheck, title: 'Private by default', text: 'Every organization sees only its own work. Passwords are hashed and sessions can be ended.' },
];

/** A soft light that follows the cursor across the grid. */
function useSpotlight() {
  return (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`);
  };
}

function Features() {
  const spotlight = useSpotlight();
  return (
    <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-28">
      <Reveal className="max-w-2xl">
        <h2 id="features-title" className={headingClass}>
          Everything your team checks during the day, in one place
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">Instead of a board here, a repository there and a spreadsheet for the rest.</p>
      </Reveal>
      <ul className="mt-14 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <Reveal as="li" key={f.title} delay={(i % 3) * 80} className="h-full">
            <div onMouseMove={spotlight} className="lp-spotlight group flex h-full flex-col gap-2 p-6">
              <f.icon className="size-4 text-muted-foreground transition-colors duration-300 group-hover:text-primary" aria-hidden />
              <h3 className="mt-2 font-medium">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </div>
          </Reveal>
        ))}
      </ul>
    </section>
  );
}

// --- GitHub ----------------------------------------------------------------------------------

type FeedItem = { icon: LucideIcon; tone: string; text: string; meta: string; time: string };

const FEED: FeedItem[] = [
  { icon: GitMerge, tone: 'text-violet-500', text: 'Pull request #42 merged', meta: 'WEB-12 Set up preview deploys moved to Done', time: 'now' },
  { icon: MessageSquare, tone: 'text-muted-foreground', text: 'Neha commented on WEB-6', meta: '"Pricing toggle is in, ready for a look."', time: '1m' },
  { icon: GitPullRequestArrow, tone: 'text-emerald-500', text: 'Pull request #45 opened', meta: 'WEB-6 Build the pricing section', time: '3m' },
  { icon: CircleDashed, tone: 'text-amber-500', text: 'Changes requested on #41', meta: 'API-9 Webhook retries with backoff', time: '8m' },
  { icon: GitMerge, tone: 'text-violet-500', text: 'Pull request #39 merged', meta: 'MOB-1 Login screen with biometrics moved to In Review', time: '12m' },
  { icon: GitPullRequestArrow, tone: 'text-emerald-500', text: 'Pull request #47 opened', meta: 'API-3 Rate limiting per API key', time: '15m' },
];

function GitHubSection() {
  const [ref, visible] = useInView<HTMLDivElement>({ once: false, rootMargin: '0px' });
  const [offset, setOffset] = useState(0);

  // A new event arrives at the top every few seconds.
  useEffect(() => {
    if (!visible || prefersReducedMotion()) return;
    const t = window.setInterval(() => setOffset((o) => (o + 1) % FEED.length), 2800);
    return () => window.clearInterval(t);
  }, [visible]);

  const items = Array.from({ length: 4 }, (_, i) => FEED[(FEED.length - offset + i) % FEED.length]!);

  return (
    <section id="github" aria-labelledby="github-title" className="scroll-mt-20 border-y bg-sidebar">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-14 px-6 py-28 lg:grid-cols-2">
        <Reveal className="max-w-md">
          <SectionLabel icon={GitPullRequestArrow}>GitHub</SectionLabel>
          <h2 id="github-title" className={cn(headingClass, 'mt-4')}>
            Your pull requests update the board
          </h2>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            Put the task key in a branch, a commit or a pull request title. DevTrack links it to the task, and the people on it
            hear when it is opened, reviewed and merged.
          </p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-lg border bg-background px-3 py-2 font-mono text-[13px]">
            <GitPullRequestArrow className="size-3.5 text-emerald-500" aria-hidden />
            <span>
              <span className="text-primary">WEB-12</span> Set up preview deploys
            </span>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <div ref={ref} className="overflow-hidden rounded-xl border bg-background shadow-2xl shadow-black/20">
            <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
              <span>Activity</span>
              <span className="flex items-center gap-1.5">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
                </span>
                Live
              </span>
            </div>
            <ul aria-label="Example activity" className="divide-y">
              {items.map((a, i) => (
                <li key={`${a.text}-${offset}-${i}`} className={cn('flex items-start gap-3 px-4 py-3.5', i === 0 && offset > 0 && 'lp-feed-in')}>
                  <a.icon className={cn('mt-0.5 size-4 shrink-0', a.tone)} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{a.text}</p>
                    <p className="truncate text-sm text-muted-foreground">{a.meta}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{i === 0 ? 'now' : `${i * 3}m`}</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// --- Insights --------------------------------------------------------------------------------

const RINGS = [
  { id: 'web', label: 'Website', done: 18, total: 24 },
  { id: 'api', label: 'API', done: 22, total: 40 },
  { id: 'mob', label: 'Mobile', done: 9, total: 25 },
  { id: 'ds', label: 'Design', done: 12, total: 14 },
];
const WORKLOAD = [
  { id: 'a', label: 'Arjun Singh', value: 7 },
  { id: 'k', label: 'Kabir Rao', value: 5 },
  { id: 'n', label: 'Neha Patel', value: 4 },
  { id: 'p', label: 'Priya Mehta', value: 2 },
];
const TREND_COUNTS = [2, 3, 1, 4, 3, 5, 2, 4, 6, 3, 5, 7, 4, 8];

function Stat({ value, label, on }: { value: number; label: string; on: boolean }) {
  const shown = useCountUp(on ? value : 0, 1200);
  return (
    <div className="bg-background px-4 py-3">
      <p className="text-2xl font-semibold tracking-[-0.03em] tabular-nums">{shown}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function InsightsSection() {
  const [ref, inView] = useInView<HTMLDivElement>({ rootMargin: '0px 0px -20% 0px' });
  const trend = useMemo(() => {
    const today = new Date();
    return TREND_COUNTS.map((count, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (TREND_COUNTS.length - 1 - i));
      return { date: d.toISOString().slice(0, 10), count };
    });
  }, []);

  return (
    <section id="insights" aria-labelledby="insights-title" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-28">
      <Reveal className="max-w-2xl">
        <SectionLabel icon={ChartPie}>Insights</SectionLabel>
        <h2 id="insights-title" className={cn(headingClass, 'mt-4')}>
          See how the work is going without asking
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Progress per project, who has too much on their plate, and what got finished, drawn from the board as it changes.
        </p>
      </Reveal>

      <div ref={ref} className="mt-14 grid gap-4 lg:grid-cols-3">
        <Reveal className="rounded-xl border bg-card p-5">
          <p className="text-sm font-medium">Project progress</p>
          <div className="mt-4">{inView ? <RadialRings items={RINGS} /> : <div className="aspect-square" />}</div>
        </Reveal>
        <Reveal delay={100} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
          <p className="text-sm font-medium">Workload</p>
          {inView ? <BarList items={WORKLOAD} /> : <div className="h-40" />}
          <div className="mt-auto grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border">
            <Stat value={26} label="Done this week" on={inView} />
            <Stat value={4} label="Overdue" on={inView} />
          </div>
        </Reveal>
        <Reveal delay={200} className="flex flex-col rounded-xl border bg-card p-5">
          <p className="text-sm font-medium">Completed tasks</p>
          <p className="text-xs text-muted-foreground">Last 14 days</p>
          <div className="mt-auto pt-4">{inView ? <AreaTrend points={trend} unit={['task completed', 'tasks completed']} /> : <div className="h-48" />}</div>
        </Reveal>
      </div>
    </section>
  );
}

// --- Search (Ctrl K) -------------------------------------------------------------------------

const SEARCH_TASKS = [
  { key: 'WEB-6', title: 'Build the pricing section', project: 'Website' },
  { key: 'WEB-21', title: 'Pricing page FAQ', project: 'Website' },
  { key: 'API-12', title: 'Pricing plans endpoint', project: 'API Platform' },
  { key: 'WEB-12', title: 'Set up preview deploys', project: 'Website' },
  { key: 'MOB-1', title: 'Login screen with biometrics', project: 'Mobile App' },
  { key: 'API-4', title: 'Login rate limits', project: 'API Platform' },
  { key: 'MOB-7', title: 'Remember me on login', project: 'Mobile App' },
];
const QUERIES = ['pricing', 'WEB-12', 'login'];

/** Types a query, shows the matches, pauses, clears, and moves on to the next one. */
function useTypingLoop(active: boolean) {
  const [text, setText] = useState(prefersReducedMotion() ? QUERIES[0]! : '');
  const state = useRef({ q: 0, typing: true });
  useEffect(() => {
    if (!active || prefersReducedMotion()) return;
    let timer = 0;
    const tick = () => {
      const target = QUERIES[state.current.q]!;
      setText((current) => {
        let next = current;
        let delay = 90;
        if (state.current.typing) {
          next = target.slice(0, current.length + 1);
          if (next === target) {
            state.current.typing = false;
            delay = 1800;
          }
        } else {
          next = current.slice(0, -1);
          delay = 35;
          if (next === '') {
            state.current.typing = true;
            state.current.q = (state.current.q + 1) % QUERIES.length;
            delay = 500;
          }
        }
        timer = window.setTimeout(tick, delay);
        return next;
      });
    };
    timer = window.setTimeout(tick, 600);
    return () => window.clearTimeout(timer);
  }, [active]);
  return text;
}

function SearchSection() {
  const [ref, visible] = useInView<HTMLDivElement>({ once: false, rootMargin: '0px' });
  const query = useTypingLoop(visible);
  const q = query.toLowerCase();
  const results = q ? SEARCH_TASKS.filter((t) => t.title.toLowerCase().includes(q) || t.key.toLowerCase().includes(q)).slice(0, 4) : SEARCH_TASKS.slice(0, 4);

  return (
    <section id="search" aria-labelledby="search-title" className="scroll-mt-20 border-y bg-sidebar">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-14 px-6 py-28 lg:grid-cols-2">
        <Reveal delay={120} className="order-2 lg:order-1">
          <div ref={ref} aria-hidden className="overflow-hidden rounded-xl border bg-popover shadow-2xl shadow-black/30">
            <div className="flex items-center gap-2.5 border-b px-4 py-3 text-sm">
              <Search className="size-4 text-muted-foreground" />
              <span className={cn(!query && 'text-muted-foreground')}>
                {query || 'Search tasks or type a key…'}
                <span className="lp-caret ml-px" />
              </span>
              <kbd className="ml-auto rounded border px-1.5 py-px text-[10.5px] text-muted-foreground">Esc</kbd>
            </div>
            <div className="p-1.5">
              <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">Tasks</p>
              <ul className="min-h-[10.5rem]">
                {results.map((t, i) => (
                  <li key={t.key} className={cn('flex items-center gap-3 rounded-md px-2.5 py-2 text-sm', i === 0 && 'bg-accent')}>
                    <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums">{t.key}</span>
                    <span className="truncate">{t.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t.project}</span>
                    {i === 0 && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex gap-4 border-t px-4 py-2 text-[11px] text-muted-foreground">
              <span>↑↓ to move</span>
              <span>Enter to open</span>
            </div>
          </div>
        </Reveal>
        <Reveal className="order-1 max-w-md lg:order-2">
          <SectionLabel icon={Search}>Search</SectionLabel>
          <h2 id="search-title" className={cn(headingClass, 'mt-4')}>
            Any task, two keys away
          </h2>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            Press <kbd className="rounded border bg-background px-1.5 py-px text-sm">Ctrl</kbd>{' '}
            <kbd className="rounded border bg-background px-1.5 py-px text-sm">K</kbd> anywhere. Type a few letters of a title or a
            key like WEB-12, and press Enter to open it on its board.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

// --- Steps, closing call to action -----------------------------------------------------------

const STEPS = [
  { title: 'Create your organization', text: 'Invite your team by email and give everyone the right role.' },
  { title: 'Plan on a board', text: 'Add projects and tasks, with owners, priorities and due dates.' },
  { title: 'Connect GitHub', text: 'Mention a task key in a pull request, and progress shows up on its own.' },
];

function Steps() {
  const [ref, inView] = useInView<HTMLOListElement>({ rootMargin: '0px 0px -25% 0px' });
  return (
    <section id="how-it-works" aria-labelledby="steps-title" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-28">
      <Reveal>
        <h2 id="steps-title" className={headingClass}>
          Set up in an afternoon
        </h2>
      </Reveal>
      <ol ref={ref} className="relative mt-12 grid gap-10 pt-10 md:grid-cols-3">
        {/* The line fills from left to right as the steps come into view. */}
        <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-border" />
        <span
          aria-hidden
          className="absolute top-0 left-0 h-px bg-primary transition-[width] duration-[1600ms] ease-out motion-reduce:transition-none"
          style={{ width: inView ? '100%' : '0%' }}
        />
        {STEPS.map((step, i) => (
          <Reveal as="li" key={step.title} delay={i * 250} className="relative flex flex-col gap-2">
            <span
              className={cn(
                'absolute -top-[2.85rem] left-0 size-2.5 rounded-full border-2 border-background transition-colors duration-500',
                inView ? 'bg-primary' : 'bg-border',
              )}
              style={{ transitionDelay: `${i * 500}ms` }}
              aria-hidden
            />
            <span className="text-sm text-muted-foreground tabular-nums">Step {i + 1}</span>
            <h3 className="text-lg font-medium">{step.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}

function ClosingCta() {
  return (
    <section className="relative overflow-hidden border-t">
      <div aria-hidden className="lp-cta-light" />
      <Reveal className="relative mx-auto flex max-w-3xl flex-col items-center px-6 py-32 text-center">
        <LogoWithName size={28} />
        <h2 className={cn(headingClass, 'mt-8')}>Give your team one place to look</h2>
        <p className="mt-4 max-w-md text-lg text-muted-foreground">Free to start. Bring your team and your repositories.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Button size="lg" asChild className="group">
            <Link to="/register">
              Create your workspace
              <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link to="/login">Log in</Link>
          </Button>
        </div>
      </Reveal>
    </section>
  );
}

// --- Footer ----------------------------------------------------------------------------------

const FOOTER_LINKS: { title: string; links: { label: string; to: string; external?: boolean }[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'Boards', to: '#boards' },
      { label: 'GitHub', to: '#github' },
      { label: 'Insights', to: '#insights' },
      { label: 'Search', to: '#search' },
    ],
  },
  {
    title: 'Get started',
    links: [
      { label: 'Create account', to: '/register' },
      { label: 'Log in', to: '/login' },
      { label: 'Reset your password', to: '/forgot-password' },
      { label: 'How it works', to: '#how-it-works' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'API docs', to: `${REPO}/blob/main/docs/api.md`, external: true },
      { label: 'Source on GitHub', to: REPO, external: true },
    ],
  },
];

const linkClass = 'text-muted-foreground transition-colors hover:text-foreground';

function FooterLink({ label, to, external }: { label: string; to: string; external?: boolean }) {
  if (external) {
    return (
      <a href={to} target="_blank" rel="noreferrer" className={cn(linkClass, 'inline-flex items-center gap-1')}>
        {label}
        <ArrowUpRight className="size-3" aria-hidden />
      </a>
    );
  }
  if (to.startsWith('#')) {
    return (
      <a href={to} className={linkClass}>
        {label}
      </a>
    );
  }
  return (
    <Link to={to} className={linkClass}>
      {label}
    </Link>
  );
}

type Health = { status: string };

function StatusPill() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health'), retry: false });
  const ok = health.data?.status === 'ok';
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground" title={health.isError ? 'The API cannot be reached' : undefined}>
      <span className={cn('size-2 rounded-full', health.isLoading ? 'bg-muted-foreground/40' : ok ? 'bg-emerald-500' : 'bg-rose-500')} aria-hidden />
      {health.isLoading ? 'Checking status…' : ok ? 'All systems normal' : 'Service unavailable'}
    </span>
  );
}

function ThemeSwitch() {
  const { resolvedMode, setTheme } = useTheme();
  const options = [
    { mode: 'light' as const, label: 'Light', icon: Sun },
    { mode: 'dark' as const, label: 'Dark', icon: Moon },
  ];
  return (
    <div role="group" aria-label="Theme" className="inline-flex rounded-md border p-0.5">
      {options.map(({ mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          aria-pressed={resolvedMode === mode}
          onClick={() => setTheme({ mode })}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            resolvedMode === mode ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function Footer() {
  return (
    <footer className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.6fr_repeat(3,1fr)] md:gap-12">
          <div className="col-span-2 flex flex-col items-start gap-4 md:col-span-1">
            <Link to="/" aria-label="DevTrack home">
              <LogoWithName size={24} />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Project tracking that knows what your code is doing. Boards, GitHub activity and insights for development teams.
            </p>
            <StatusPill />
          </div>
          {FOOTER_LINKS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="text-sm font-medium">{group.title}</h2>
              <ul className="mt-4 flex flex-col gap-2.5 text-sm">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <FooterLink {...link} />
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-14 flex flex-col-reverse items-center justify-between gap-4 border-t pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} DevTrack</p>
          <ThemeSwitch />
        </div>
      </div>
    </footer>
  );
}
